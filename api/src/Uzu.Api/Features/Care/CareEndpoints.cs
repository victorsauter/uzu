using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// The life of a confirmed care (V2 spec §4.11, ADR 0053): read it, cancel it, stop the weekly series of its request, its
/// journal, and my cares. The end, the next occurrence, the reminder and the expiry of requests are <see cref="CareJob"/>.
/// </summary>
/// <remarks>
/// <b>Who sees a care</b> (<see cref="VisibleTo"/>): its carer, its request's creator (while they own every dog of it) and the humans, whatever their role,
/// of its request's dogs (the journal is theirs, spec §4.11), unless the request was removed by an administrator or the
/// care's counterpart is hidden for them (block). Anyone else gets 404 <c>care.not_found</c>.
/// </remarks>
public static class CareEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    private const string JournalList = "care-journal";

    public static IEndpointRouteBuilder MapCareEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Care");

        group.MapGet("/cares/{id:guid}", GetCare)
            .WithName("getCare")
            .WithSummary("Read a care: its carer, the request's creator and the humans of its dogs only.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/cares/{id:guid}/cancel", CancelCare)
            .WithName("cancelCare")
            .WithSummary("Cancel a care before its end (the carer, the request's creator or an owner of one of its dogs), with an optional reason of 500 characters at most. The carer's upcoming registrations of those dogs during the care are cancelled and the other party is told (care_cancelled). A one-off request whose only care is cancelled is cancelled; a weekly series goes on.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/care-requests/{id:guid}/stop-series", StopSeries)
            .WithName("stopCareSeries")
            .WithSummary("Stop the weekly repetition of an open or confirmed request (its creator, an owner of one of its dogs, or its carer): no occurrence is created after the upcoming one, which stays.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/cares/{id:guid}/journal", ListJournal)
            .WithName("listCareJournal")
            .WithSummary("The care's journal: the souvenirs linked to it, newest first, whatever their audience, for its carer and the humans of its dogs (opaque cursor: send 'next' back as 'before').")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/me/cares", ListMyCares)
            .WithName("listMyCares")
            .WithSummary("My cares as owner (role Owner: requests I created or for dogs I own) or as carer (role Carer), upcoming (ongoing included, soonest first) or past (most recent first), whatever their status.")
            .WithRequiredQueryParameters("role")
            .ProducesValidationProblem();

        return routes;
    }

    /// <summary>
    /// The cares <paramref name="viewerId"/> may see (see the remarks of the class), except those whose counterpart is
    /// hidden for them (<see cref="BlockQueries"/>, either direction): the request's creator for its carer, the carer for
    /// everyone else. Such a care answers 404 like an unknown one and is absent from lists (review: a block ends the care
    /// relationship, <see cref="CareRules.EndCareBetweenAsync"/>).
    /// </summary>
    public static IQueryable<Care> VisibleTo(this IQueryable<Care> cares, UzuDbContext db, Guid viewerId)
    {
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        return cares.Where(c => c.CareRequest.RemovedAt == null
            && (c.CarerId == viewerId
                ? c.CareRequest.CreatedById == null || !hidden.Contains(c.CareRequest.CreatedById.Value)
                : c.CarerId == null || !hidden.Contains(c.CarerId.Value))
            && (c.CarerId == viewerId
                || (c.CareRequest.CreatedById == viewerId
                    && c.CareRequest.Dogs.All(d => d.Dog.Members.Any(m => m.UserId == viewerId && m.Role == DogMemberRole.Owner)))
                || c.CareRequest.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == viewerId))));
    }

    private static async Task<Results<Ok<CareResponse>, ProblemHttpResult>> GetCare(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var response = (await ResponsesAsync(db.Cares.VisibleTo(db, principal.GetUserId()).Where(c => c.Id == id), cancellationToken)).SingleOrDefault();
        return response is null ? NotFound() : TypedResults.Ok(response);
    }

    private static async Task<Results<Ok<CareResponse>, ProblemHttpResult>> CancelCare(
        Guid id,
        CancelCareRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var requestId = await db.Cares.VisibleTo(db, userId).Where(c => c.Id == id).Select(c => (Guid?)c.CareRequestId).SingleOrDefaultAsync(cancellationToken);
        if (requestId is null)
        {
            return NotFound();
        }

        // Lock order (spec §4.11): the account the care will reference (cancelledById), then the request; the care is read
        // again under the lock, so a concurrent cancellation or the end of the care is seen.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockAccountsForKeyShareAsync(db, [userId], cancellationToken);
        await CareRules.LockRequestsAsync(db, [requestId.Value], cancellationToken);
        var care = await db.Cares.VisibleTo(db, userId).SingleOrDefaultAsync(c => c.Id == id, cancellationToken);
        var careRequest = await db.CareRequests.AsNoTracking()
            .Include(r => r.Dogs).ThenInclude(d => d.Dog).ThenInclude(d => d.Members)
            .AsSplitQuery()
            .SingleAsync(r => r.Id == requestId, cancellationToken);
        if (care is null)
        {
            return NotFound();
        }

        if (care.CarerId != userId && !CareRules.Manages(careRequest, userId))
        {
            return CareRules.Forbidden("Only the carer, the creator of the request or an owner of one of its dogs can cancel a care.");
        }

        // Before its end only: a care over or about to be completed by the job, completed or already cancelled, stays.
        if (care.Status != CareStatus.Scheduled || care.EndsAt <= now)
        {
            return Problems.Conflict(ErrorCodes.CareNotCancellable, "The care is over or already cancelled.");
        }

        care.Status = CareStatus.Cancelled;
        care.CancelledById = userId;
        care.CancelReason = string.IsNullOrWhiteSpace(request.Reason) ? null : request.Reason.Trim();
        await db.SaveChangesAsync(cancellationToken);
        await CareCancellation.CancelOneOffRegistrationsAsync(db, [care.Id], now, cancellationToken);
        await CareCancellation.SettleLockedRequestsAsync(db, [careRequest.Id], now, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        notifications.Enqueue(CareCancellation.Cancelled(care, careRequest.Kind, userId, CareCancellation.OtherParty(care, careRequest, userId)));
        return TypedResults.Ok((await ResponsesAsync(db.Cares.Where(c => c.Id == id), cancellationToken)).Single());
    }

    private static async Task<Results<Ok<CareRequestResponse>, ProblemHttpResult>> StopSeries(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();

        // The request row is locked: the series job creating the next occurrence runs before or after the stop.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var careRequest = await CareRules.LockVisibleAsync(db, id, userId, cancellationToken);
        if (careRequest is null)
        {
            return CareRules.NotFound();
        }

        var isCarer = await db.Cares.AnyAsync(c => c.CareRequestId == id && c.CarerId == userId, cancellationToken);
        if (!isCarer && !CareRules.Manages(careRequest, userId))
        {
            return CareRules.Forbidden("Only the creator of the request, an owner of one of its dogs or its carer can stop the series.");
        }

        // A request that does not repeat, whose series is already stopped, or that is over (cancelled, expired,
        // completed) has no series to stop.
        if (!careRequest.RepeatWeekly
            || careRequest.SeriesStoppedAt is not null
            || careRequest.Status is not (CareRequestStatus.Open or CareRequestStatus.Confirmed))
        {
            return Problems.Conflict(ErrorCodes.CareNotInSeries, "The request has no weekly series going on.");
        }

        careRequest.SeriesStoppedAt = now;
        await db.SaveChangesAsync(cancellationToken);

        // Stopped between two occurrences (the latest one cancelled before its start), the request has nothing left.
        await CareCancellation.SettleLockedRequestsAsync(db, [id], now, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok((await CareRequestViews.ResponseAsync(db, id, userId, now, cancellationToken))!);
    }

    private static async Task<Results<Ok<SouvenirPageResponse>, ProblemHttpResult>> ListJournal(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await db.Cares.VisibleTo(db, viewerId).AnyAsync(c => c.Id == id, cancellationToken))
        {
            return NotFound();
        }

        // Every souvenir read goes through SouvenirQueries.VisibleTo: the parties see the « Amis seulement » ones linked to
        // the care, but never a removed one, nor one whose author is suspended or hidden for them.
        var souvenirs = SouvenirQueries.VisibleTo(db, viewerId).Where(s => s.CareId == id);
        return await SouvenirEndpoints.SouvenirPageAsync(db, viewerId, souvenirs, JournalList, before, limit, cancellationToken);
    }

    private static async Task<Results<Ok<List<CareResponse>>, ProblemHttpResult>> ListMyCares(
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        MyCareRole? role,
        MyWalksPeriod when = MyWalksPeriod.Upcoming,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        // Built-in validation does not enforce [Required] on query parameters.
        if (role is null)
        {
            return Problems.Validation(nameof(role), "The role field is required.");
        }

        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var cares = db.Cares.VisibleTo(db, userId);
        cares = role == MyCareRole.Owner
            ? cares.Where(c => (c.CareRequest.CreatedById == userId
                    && c.CareRequest.Dogs.All(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner)))
                || c.CareRequest.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner)))
            : cares.Where(c => c.CarerId == userId);

        // Upcoming until it ends (an ongoing one included); cancelled and completed cares are kept, with their status.
        cares = when == MyWalksPeriod.Upcoming
            ? cares.Where(c => c.EndsAt > now).OrderBy(c => c.StartsAt).ThenBy(c => c.Id)
            : cares.Where(c => c.EndsAt <= now).OrderByDescending(c => c.StartsAt).ThenBy(c => c.Id);

        return TypedResults.Ok(await ResponsesAsync(cares.Take(limit), cancellationToken));
    }

    /// <summary>The cares of <paramref name="query"/> (already filtered for the reader, ordered and limited) as responses.</summary>
    internal static async Task<List<CareResponse>> ResponsesAsync(IQueryable<Care> query, CancellationToken cancellationToken)
    {
        var cares = await query.AsNoTracking()
            .Include(c => c.Carer)
            .Include(c => c.CancelledBy)
            .Include(c => c.CareRequest).ThenInclude(r => r.CreatedBy)
            .Include(c => c.CareRequest).ThenInclude(r => r.Dogs).ThenInclude(d => d.Dog)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        return cares.Select(c => new CareResponse(
            c.Id,
            c.CareRequestId,
            c.CareRequest.Kind,
            c.CareRequest.Place,
            c.Carer is { } carer ? UserSummaryResponse.From(carer) : null,
            c.CareRequest.CreatedBy is { } creator ? UserSummaryResponse.From(creator) : null,
            c.CareRequest.Dogs.Select(d => d.Dog).OrderBy(d => d.Name).ThenBy(d => d.Id).Select(DogSummaryResponse.From).ToList(),
            c.StartsAt,
            c.EndsAt,
            c.Status,
            c.CancelledBy is { } cancelledBy ? UserSummaryResponse.From(cancelledBy) : null,
            c.CancelReason)).ToList();
    }

    private static ProblemHttpResult NotFound() => Problems.NotFound(ErrorCodes.CareNotFound, "The care does not exist.");
}
