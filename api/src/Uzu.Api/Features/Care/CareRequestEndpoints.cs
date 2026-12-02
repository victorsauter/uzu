using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>Care requests (V2 spec §4.11, ADR 0053): create, read, edit while open, cancel, search, my requests.</summary>
public static class CareRequestEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;
    public const double DefaultRadiusKm = 15;
    public const double MaxRadiusKm = 100;

    public static IEndpointRouteBuilder MapCareRequestEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Care");

        group.MapPost("/care-requests", CreateCareRequest)
            .WithName("createCareRequest")
            .WithSummary("Create a walk or care request for 1 to 5 dogs one owns (primary or co-owner), targeted at one person and/or published around one's area. A target receives an invitation (care_invited).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/care-requests", SearchCareRequests)
            .WithName("searchCareRequests")
            .WithSummary("Published, open, upcoming requests around a point, soonest first, then nearest.")
            .WithRequiredQueryParameters("lat", "lng")
            .ProducesValidationProblem();

        group.MapGet("/care-requests/{id:guid}", GetCareRequest)
            .WithName("getCareRequest")
            .WithSummary("Get a care request as the signed-in user may see it.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/care-requests/{id:guid}", UpdateCareRequest)
            .WithName("updateCareRequest")
            .WithSummary("Edit an open request (its creator only): note, dates, place, repetition, publication. Dogs, kind and target do not change.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/care-requests/{id:guid}/cancel", CancelCareRequest)
            .WithName("cancelCareRequest")
            .WithSummary("Cancel an open or confirmed request (its creator or an owner of one of its dogs): pending applications are declined, upcoming cares cancelled, candidates and carer told. Idempotent on a cancelled request.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/me/care-requests", ListMyCareRequests)
            .WithName("listMyCareRequests")
            .WithSummary("My requests (role Owner: created by me or for dogs I own) or the requests I applied or was invited to (role Carer), upcoming or past.")
            .WithRequiredQueryParameters("role")
            .ProducesValidationProblem();

        return routes;
    }

    private static async Task<Results<Created<CareRequestResponse>, ProblemHttpResult>> CreateCareRequest(
        CreateCareRequestRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();

        // Rules of the body itself first (spec §4.11): targeted and/or published, a walk starts from the owner's home.
        var errors = new Dictionary<string, string[]>();
        if (request.TargetUserId is null && !request.IsPublished)
        {
            errors["targetUserId"] = ["A request is targeted at someone, published, or both."];
        }
        else if (request.TargetUserId == userId)
        {
            errors["targetUserId"] = ["A request cannot target its creator."];
        }

        if (request.Kind == CareKind.OneOffWalk && request.Place != CarePlace.OwnerHome)
        {
            errors["place"] = ["A walk starts from the owner's home."];
        }

        if (request.RepeatUntil is not null && !request.RepeatWeekly)
        {
            errors["repeatUntil"] = ["The end of a series requires repeatWeekly."];
        }

        if (errors.Count > 0)
        {
            return Problems.Validation(errors);
        }

        var startsAt = request.StartsAt.ToUniversalTime();
        var endsAt = request.EndsAt.ToUniversalTime();
        var repeatUntil = request.RepeatUntil?.ToUniversalTime();
        if (CareRules.PeriodError(request.Kind, startsAt, endsAt, request.RepeatWeekly, repeatUntil, now) is { } reason)
        {
            return CareRules.InvalidPeriod(reason);
        }

        // Lock order (spec §4.11): the accounts the new rows reference, then the dogs. The dogs are share-locked so that a
        // deletion or a change of owners waits for the request to be written, or happens before it is checked.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockAccountsForKeyShareAsync(db, request.TargetUserId is { } t ? [userId, t] : [userId], cancellationToken);
        var dogIds = request.DogIds.Distinct().Order().ToArray();
        await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM dogs WHERE id = ANY({dogIds}) ORDER BY id FOR SHARE").ToListAsync(cancellationToken);
        var dogs = await db.Dogs.Include(d => d.Members).Where(d => dogIds.Contains(d.Id)).ToListAsync(cancellationToken);

        // Each dog must be one the creator owns: an unknown dog (or one whose humans are all hidden from an unlinked
        // creator) is 404 dog.not_found; a carer or an unlinked person is 403 care.forbidden (spec §4.9, §4.11).
        if (dogs.Count != dogIds.Length)
        {
            return DogEndpoints.DogNotFound();
        }

        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
        if (dogs.Any(d => DogAccess.LinkOf(d, userId) is null && d.IsHidden(hidden)))
        {
            return DogEndpoints.DogNotFound();
        }

        if (!dogs.All(d => DogAccess.CanCreateCareRequest(DogAccess.LinkOf(d, userId))))
        {
            return CareRules.Forbidden("Only an owner of each dog can ask for a walk or a care.");
        }

        // The target: an existing account that owns none of the dogs. A block in either direction is not an error: the
        // request is created as asked, but no invitation is (spec §4.4, §4.11), so the answer is identical.
        var targetBlocked = false;
        if (request.TargetUserId is { } targetId)
        {
            if (!await db.Users.AnyAsync(u => u.Id == targetId, cancellationToken))
            {
                return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
            }

            if (dogs.Any(d => DogAccess.CanCreateCareRequest(DogAccess.LinkOf(d, targetId))))
            {
                return Problems.Validation("targetUserId", "A request cannot target an owner of one of its dogs.");
            }

            targetBlocked = hidden.Contains(targetId);
        }

        var creator = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId, cancellationToken);
        if (request.IsPublished && creator.HomeArea is null)
        {
            return HomeAreaRequired();
        }

        var careRequest = new CareRequest
        {
            CreatedById = userId,
            Kind = request.Kind,
            Place = request.Place,
            StartsAt = startsAt,
            EndsAt = endsAt,
            RepeatWeekly = request.RepeatWeekly,
            RepeatUntil = repeatUntil,
            Note = request.Note?.Trim() ?? "",
            TargetUserId = request.TargetUserId,
            IsPublished = request.IsPublished,
            Area = request.IsPublished ? creator.HomeArea : null,
            AreaLabel = request.IsPublished ? creator.HomeAreaLabel : null,
        };
        foreach (var dog in dogs)
        {
            careRequest.Dogs.Add(new CareRequestDog { CareRequestId = careRequest.Id, DogId = dog.Id });
        }

        // The target's invitation, with its care conversation between the creator and the target (V2 spec §4.11, §4.13).
        if (request.TargetUserId is { } invitedId && !targetBlocked)
        {
            careRequest.Applications.Add(new CareApplication
            {
                CareRequestId = careRequest.Id,
                CarerId = invitedId,
                Origin = CareApplicationOrigin.Invited,
                Conversation = Conversation.ForCare(userId, invitedId),
            });
        }

        db.CareRequests.Add(careRequest);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (request.TargetUserId is { } notifiedId && !targetBlocked)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareInvited, NotificationSubject.ForCareRequest(careRequest.Id, careRequest.Kind, careRequest.StartsAt), userId, [notifiedId]));
        }

        var response = await CareRequestViews.ResponseAsync(db, careRequest.Id, userId, now, cancellationToken);
        return TypedResults.Created($"/api/v1/care-requests/{careRequest.Id}", response!);
    }

    private static async Task<Results<Ok<List<CareRequestSummaryResponse>>, ProblemHttpResult>> SearchCareRequests(
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        [Range(-90d, 90d)] double? lat,
        [Range(-180d, 180d)] double? lng,
        [Range(0d, MaxRadiusKm, MinimumIsExclusive = true)] double radiusKm = DefaultRadiusKm,
        DateTimeOffset? from = null,
        DateTimeOffset? to = null,
        CareKind? kind = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        // Built-in validation does not enforce [Required] on query parameters.
        if (lat is null || lng is null)
        {
            var errors = new Dictionary<string, string[]>();
            if (lat is null)
            {
                errors[nameof(lat)] = ["The lat field is required."];
            }

            if (lng is null)
            {
                errors[nameof(lng)] = ["The lng field is required."];
            }

            return Problems.Validation(errors);
        }

        // Npgsql only writes UTC offsets to timestamptz.
        from = from?.ToUniversalTime();
        to = to?.ToUniversalTime();
        var now = timeProvider.GetUtcNow();
        var start = from > now ? from.Value : now;
        if (to < start)
        {
            return Problems.Validation(nameof(to), "The end of the period must be after its start.");
        }

        // The point received is only used for this search: it is neither stored nor logged.
        var viewerId = principal.GetUserId();
        var point = Walk.CreatePoint(lat.Value, lng.Value);
        var radiusMeters = radiusKm * 1000;
        var requests = db.CareRequests.VisibleTo(db, viewerId)
            .Where(r => r.IsPublished
                && r.Status == CareRequestStatus.Open
                && r.StartsAt > start
                && r.Area != null
                && r.Area.IsWithinDistance(point, radiusMeters));
        if (to is not null)
        {
            requests = requests.Where(r => r.StartsAt <= to);
        }

        if (kind is not null)
        {
            requests = requests.Where(r => r.Kind == kind);
        }

        var page = requests.OrderBy(r => r.StartsAt).ThenBy(r => r.Area!.Distance(point)).ThenBy(r => r.Id).Take(limit);
        return TypedResults.Ok(await CareRequestViews.SummariesAsync(page, cancellationToken));
    }

    private static async Task<Results<Ok<CareRequestResponse>, ProblemHttpResult>> GetCareRequest(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var response = await CareRequestViews.ResponseAsync(db, id, principal.GetUserId(), timeProvider.GetUtcNow(), cancellationToken);
        return response is null ? CareRules.NotFound() : TypedResults.Ok(response);
    }

    private static async Task<Results<Ok<CareRequestResponse>, ProblemHttpResult>> UpdateCareRequest(
        Guid id,
        UpdateCareRequestRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();

        // The request row is locked: an acceptance or a cancellation at the same time runs before or after the edit.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var careRequest = await CareRules.LockVisibleAsync(db, id, userId, cancellationToken);
        if (careRequest is null)
        {
            return CareRules.NotFound();
        }

        if (!CareRules.IsActiveCreator(careRequest, userId))
        {
            return CareRules.Forbidden("Only the creator of the request can edit it.");
        }

        if (careRequest.Status != CareRequestStatus.Open)
        {
            return CareRules.NotOpen();
        }

        // The state after the edit, checked as a whole.
        var place = request.Place ?? careRequest.Place;
        var startsAt = request.StartsAt?.ToUniversalTime() ?? careRequest.StartsAt;
        var endsAt = request.EndsAt?.ToUniversalTime() ?? careRequest.EndsAt;
        var repeatWeekly = request.RepeatWeekly ?? careRequest.RepeatWeekly;
        var repeatUntil = request.RepeatUntilSpecified ? request.RepeatUntil?.ToUniversalTime() : careRequest.RepeatUntil;
        var isPublished = request.IsPublished ?? careRequest.IsPublished;

        var errors = new Dictionary<string, string[]>();
        if (careRequest.Kind == CareKind.OneOffWalk && place != CarePlace.OwnerHome)
        {
            errors["place"] = ["A walk starts from the owner's home."];
        }

        if (!isPublished && careRequest.TargetUserId is null)
        {
            errors["isPublished"] = ["A request is targeted at someone, published, or both."];
        }

        if (!repeatWeekly && repeatUntil is not null)
        {
            if (request.RepeatUntilSpecified)
            {
                errors["repeatUntil"] = ["The end of a series requires repeatWeekly."];
            }
            else
            {
                repeatUntil = null;
            }
        }

        if (errors.Count > 0)
        {
            return Problems.Validation(errors);
        }

        if (CareRules.PeriodError(careRequest.Kind, startsAt, endsAt, repeatWeekly, repeatUntil, now) is { } reason)
        {
            return CareRules.InvalidPeriod(reason);
        }

        // Publishing copies the creator's current cell and commune; unpublishing forgets them (spec §4.11).
        if (isPublished && !careRequest.IsPublished)
        {
            var creator = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId, cancellationToken);
            if (creator.HomeArea is null)
            {
                return HomeAreaRequired();
            }

            careRequest.Area = creator.HomeArea;
            careRequest.AreaLabel = creator.HomeAreaLabel;
        }
        else if (!isPublished)
        {
            careRequest.Area = null;
            careRequest.AreaLabel = null;
        }

        if (request.Note is not null)
        {
            careRequest.Note = request.Note.Trim();
        }

        careRequest.Place = place;
        careRequest.StartsAt = startsAt;
        careRequest.EndsAt = endsAt;
        careRequest.RepeatWeekly = repeatWeekly;
        careRequest.RepeatUntil = repeatUntil;
        careRequest.IsPublished = isPublished;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return TypedResults.Ok((await CareRequestViews.ResponseAsync(db, id, userId, now, cancellationToken))!);
    }

    private static async Task<Results<Ok<CareRequestResponse>, ProblemHttpResult>> CancelCareRequest(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var careRequest = await CareRules.LockVisibleAsync(db, id, userId, cancellationToken);
        if (careRequest is null)
        {
            return CareRules.NotFound();
        }

        if (!CareRules.Manages(careRequest, userId))
        {
            return CareRules.Forbidden("Only the creator of the request or an owner of one of its dogs can cancel it.");
        }

        // Cancelling again changes nothing (a retry after a lost answer); an expired or completed request cannot be cancelled.
        List<NotificationRequest> told = [];
        if (careRequest.Status is CareRequestStatus.Open or CareRequestStatus.Confirmed)
        {
            told = await CareRules.CancelLockedRequestsAsync(db, [id], userId, now, cancellationToken);
        }
        else if (careRequest.Status != CareRequestStatus.Cancelled)
        {
            return CareRules.Forbidden("Only an open or confirmed request can be cancelled.");
        }

        await transaction.CommitAsync(cancellationToken);
        foreach (var notification in told)
        {
            notifications.Enqueue(notification);
        }

        return TypedResults.Ok((await CareRequestViews.ResponseAsync(db, id, userId, now, cancellationToken))!);
    }

    private static async Task<Results<Ok<List<CareRequestResponse>>, ProblemHttpResult>> ListMyCareRequests(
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
        var requests = db.CareRequests.VisibleTo(db, userId);
        requests = role == MyCareRole.Owner
            ? requests.Where(r => (r.CreatedById == userId && r.Dogs.All(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner)))
                || r.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner)))
            : requests.Where(r => r.Applications.Any(a => a.CarerId == userId));

        // Upcoming until it ends (an ongoing one included); cancelled and expired requests are kept, with their status.
        requests = when == MyWalksPeriod.Upcoming
            ? requests.Where(r => r.EndsAt > now).OrderBy(r => r.StartsAt).ThenBy(r => r.Id)
            : requests.Where(r => r.EndsAt <= now).OrderByDescending(r => r.StartsAt).ThenBy(r => r.Id);

        return TypedResults.Ok(await CareRequestViews.ResponsesAsync(db, requests.Take(limit), userId, now, cancellationToken));
    }

    private static ProblemHttpResult HomeAreaRequired() =>
        Problems.Conflict(ErrorCodes.CareHomeAreaRequired, "Publishing a request requires an area.");
}
