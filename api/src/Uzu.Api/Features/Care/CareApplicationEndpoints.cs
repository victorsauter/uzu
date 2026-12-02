using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// Applications to care requests (V2 spec §4.11, ADR 0053): apply, list the ranked candidates, accept, decline, withdraw.
/// Accepting locks the request (single winner) and then the dogs, in the lock order of <see cref="CareRules"/>.
/// </summary>
public static class CareApplicationEndpoints
{
    public static IEndpointRouteBuilder MapCareApplicationEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/care-requests/{id:guid}/applications").WithTags("Care");

        group.MapPost("", ApplyToCareRequest)
            .WithName("applyToCareRequest")
            .WithSummary("Apply to a published, open request (500-character message at most); its creator receives care_application. One application per person; an owner of the dogs cannot apply.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("", ListCandidates)
            .WithName("listCareCandidates")
            .WithSummary("The request's applications, ranked: friends of the creator first, then friends in common, walks done together, rating and distance (the creator and the owners of the dogs).")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/{applicationId:guid}/accept", AcceptApplication)
            .WithName("acceptCareApplication")
            .WithSummary("Accept a pending application (an invitation: its target; an application: the creator). Creates the care, confirms the request, declines the other pending applications; of two simultaneous acceptances only one succeeds (409 care.not_open).")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/{applicationId:guid}/decline", DeclineApplication)
            .WithName("declineCareApplication")
            .WithSummary("Decline a pending application (an invitation: its target; an application: the creator); the other party receives care_declined.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/{applicationId:guid}", WithdrawApplication)
            .WithName("withdrawCareApplication")
            .WithSummary("Withdraw one's pending application, without notification.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return routes;
    }

    private static async Task<Results<Created<CareApplicationResponse>, ProblemHttpResult>> ApplyToCareRequest(
        Guid id,
        ApplyToCareRequestRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // Lock order: the candidate's account (referenced by the new row), then the request, locked so that an acceptance
        // or a cancellation running at the same time either sees this application or makes it impossible.
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockAccountsForKeyShareAsync(db, [userId], cancellationToken);
        var careRequest = await CareRules.LockVisibleAsync(db, id, userId, cancellationToken);
        if (careRequest is null)
        {
            return CareRules.NotFound();
        }

        if (CareRules.Manages(careRequest, userId))
        {
            return CareRules.Forbidden("An owner of the dogs cannot apply to their own request.");
        }

        if (await db.CareApplications.AnyAsync(a => a.CareRequestId == id && a.CarerId == userId, cancellationToken))
        {
            return Problems.Conflict(ErrorCodes.CareAlreadyApplied, "You have already applied to this request.");
        }

        // Someone who sees an unpublished request without being one of its managers is its target or a candidate, and has
        // an application already: only a published request reaches this point. A request whose start has passed is no
        // longer open, even before the job marks it Expired.
        if (!CareRules.IsOpenAt(careRequest, timeProvider.GetUtcNow()) || !careRequest.IsPublished)
        {
            return CareRules.NotOpen();
        }

        // Its care conversation, between the creator and the candidate, is created with it (V2 spec §4.11, §4.13).
        var application = new CareApplication
        {
            CareRequestId = id,
            CarerId = userId,
            Origin = CareApplicationOrigin.Applied,
            Message = request.Message?.Trim() ?? "",
            Conversation = Conversation.ForCare(careRequest.CreatedById, userId),
        };
        db.CareApplications.Add(application);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (careRequest.CreatedById is { } creatorId)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareApplication, NotificationSubject.ForCareRequest(id, careRequest.Kind, careRequest.StartsAt), userId, [creatorId]));
        }

        await db.Entry(application).Reference(a => a.Carer).LoadAsync(cancellationToken);
        return TypedResults.Created($"/api/v1/care-requests/{id}/applications/{application.Id}", CareApplicationResponse.From(application));
    }

    private static async Task<Results<Ok<List<CandidateResponse>>, ProblemHttpResult>> ListCandidates(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var careRequest = await CareRules.FindVisibleAsync(db, id, userId, cancellationToken);
        if (careRequest is null)
        {
            return CareRules.NotFound();
        }

        if (!CareRules.Manages(careRequest, userId))
        {
            return CareRules.Forbidden("Only the creator of the request and the owners of its dogs see its candidates.");
        }

        return TypedResults.Ok(await CareCandidates.ListAsync(db, careRequest, userId, timeProvider.GetUtcNow(), cancellationToken));
    }

    private static async Task<Results<Ok<CareApplicationResponse>, ProblemHttpResult>> AcceptApplication(
        Guid id,
        Guid applicationId,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();

        // The candidate never changes: read without lock, so that their account is locked first (lock order: account, care
        // request, dogs). The care written below references it.
        var carerId = await db.CareApplications
            .Where(a => a.Id == applicationId && a.CareRequestId == id)
            .Select(a => (Guid?)a.CarerId)
            .SingleOrDefaultAsync(cancellationToken);
        if (carerId is null)
        {
            return CareRules.NotFound();
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockAccountsForKeyShareAsync(db, [carerId.Value], cancellationToken);
        var (careRequest, application, problem) = await DecidableAsync(db, id, applicationId, userId, cancellationToken);
        if (problem is not null)
        {
            return problem;
        }

        // Single winner (spec §4.11): the request is locked, and only an open request accepts, before its start.
        if (!CareRules.IsOpenAt(careRequest!, timeProvider.GetUtcNow()))
        {
            return CareRules.NotOpen();
        }

        if (application!.Status != CareApplicationStatus.Pending)
        {
            return ApplicationNotPending();
        }

        // Then the dogs, by increasing id: a deletion of one of them either happened before (the dog is gone from the
        // request) or waits for the care to be written; it locks the request first, so the two cannot deadlock.
        var dogIds = careRequest!.Dogs.Select(d => d.DogId).Order().ToArray();
        await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM dogs WHERE id = ANY({dogIds}) ORDER BY id FOR SHARE").ToListAsync(cancellationToken);

        var others = await db.CareApplications
            .Where(a => a.CareRequestId == id && a.Id != applicationId && a.Status == CareApplicationStatus.Pending)
            .Select(a => a.CarerId)
            .ToListAsync(cancellationToken);
        await db.CareApplications
            .Where(a => a.CareRequestId == id && a.Id != applicationId && a.Status == CareApplicationStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, CareApplicationStatus.Declined), cancellationToken);

        var care = new Care
        {
            CareRequestId = id,
            CarerId = application.CarerId,
            StartsAt = careRequest.StartsAt,
            EndsAt = careRequest.EndsAt,
        };
        db.Cares.Add(care);
        application.Status = CareApplicationStatus.Accepted;
        careRequest.Status = CareRequestStatus.Confirmed;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        // The other party: the creator when the target accepts their invitation, the candidate when the creator accepts.
        var otherParty = application.Origin == CareApplicationOrigin.Invited ? careRequest.CreatedById : application.CarerId;
        if (otherParty is { } otherId)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareAccepted, NotificationSubject.ForCare(care.Id, careRequest.Kind, care.StartsAt), userId, [otherId]));
        }

        if (others.Count > 0)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareDeclined, NotificationSubject.ForCareRequest(id, careRequest.Kind, careRequest.StartsAt), userId, others));
        }

        await db.Entry(application).Reference(a => a.Carer).LoadAsync(cancellationToken);
        await db.Entry(application).Reference(a => a.Conversation).LoadAsync(cancellationToken);
        return TypedResults.Ok(CareApplicationResponse.From(application));
    }

    private static async Task<Results<Ok<CareApplicationResponse>, ProblemHttpResult>> DeclineApplication(
        Guid id,
        Guid applicationId,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        CancellationToken cancellationToken)
    {
        // The request is locked like for an acceptance, so that declining and accepting the same application cannot both pass.
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (careRequest, application, problem) = await DecidableAsync(db, id, applicationId, userId, cancellationToken);
        if (problem is not null)
        {
            return problem;
        }

        if (application!.Status != CareApplicationStatus.Pending)
        {
            return ApplicationNotPending();
        }

        application.Status = CareApplicationStatus.Declined;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        // The target declining their invitation tells the creator (« {nom} ne peut pas assurer… »); the creator declining an
        // application tells the candidate (« … ne se fera pas avec toi. »).
        var toCreator = application.Origin == CareApplicationOrigin.Invited;
        var recipient = toCreator ? careRequest!.CreatedById : application.CarerId;
        if (recipient is { } recipientId)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareDeclined,
                NotificationSubject.ForCareRequest(id, careRequest!.Kind, careRequest.StartsAt),
                userId,
                [recipientId],
                toCreator ? NotificationTexts.CareDeclinedToCreator : null));
        }

        await db.Entry(application).Reference(a => a.Carer).LoadAsync(cancellationToken);
        await db.Entry(application).Reference(a => a.Conversation).LoadAsync(cancellationToken);
        return TypedResults.Ok(CareApplicationResponse.From(application));
    }

    private static async Task<Results<Ok<CareApplicationResponse>, ProblemHttpResult>> WithdrawApplication(
        Guid id, Guid applicationId, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var careRequest = await CareRules.LockVisibleAsync(db, id, userId, cancellationToken);
        var application = careRequest is null
            ? null
            : await db.CareApplications.Include(a => a.Carer).Include(a => a.Conversation).SingleOrDefaultAsync(a => a.Id == applicationId && a.CareRequestId == id, cancellationToken);
        if (application is null)
        {
            return CareRules.NotFound();
        }

        if (application.CarerId != userId)
        {
            return CareRules.Forbidden("Only the candidate can withdraw their application.");
        }

        if (application.Status != CareApplicationStatus.Pending)
        {
            return ApplicationNotPending();
        }

        application.Status = CareApplicationStatus.Withdrawn;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(CareApplicationResponse.From(application));
    }

    /// <summary>
    /// Locks the request (visible to <paramref name="userId"/>) and loads the application, then checks that the user is the
    /// one who decides it (spec §4.11): the target for an invitation, the creator for an application; otherwise 403
    /// <c>care.forbidden</c>. Unknown or invisible, or whose other party is hidden for the user: 404 <c>care.not_found</c>.
    /// </summary>
    private static async Task<(CareRequest? Request, CareApplication? Application, ProblemHttpResult? Problem)> DecidableAsync(
        UzuDbContext db, Guid id, Guid applicationId, Guid userId, CancellationToken cancellationToken)
    {
        var careRequest = await CareRules.LockVisibleAsync(db, id, userId, cancellationToken);
        var application = careRequest is null
            ? null
            : await db.CareApplications.SingleOrDefaultAsync(a => a.Id == applicationId && a.CareRequestId == id, cancellationToken);
        if (careRequest is null || application is null)
        {
            return (null, null, CareRules.NotFound());
        }

        // An application whose other party is hidden for the user (block, either direction) does not exist for them
        // (review): the candidate for anyone else, the creator for the candidate.
        var counterpart = application.CarerId == userId ? careRequest.CreatedById : application.CarerId;
        if (counterpart is { } otherId && await BlockQueries.IsBlockedEitherWayAsync(db, userId, otherId, cancellationToken))
        {
            return (null, null, CareRules.NotFound());
        }

        // An application is decided by the creator while they still own every dog of the request (review).
        var decides = application.Origin == CareApplicationOrigin.Invited
            ? application.CarerId == userId
            : CareRules.IsActiveCreator(careRequest, userId);
        return decides
            ? (careRequest, application, null)
            : (null, null, CareRules.Forbidden(application.Origin == CareApplicationOrigin.Invited
                ? "Only the person invited can answer an invitation."
                : "Only the creator of the request can answer an application."));
    }

    private static ProblemHttpResult ApplicationNotPending() =>
        Problems.Conflict(ErrorCodes.CareApplicationNotPending, "The application is no longer pending.");
}
