using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Users;

public static class UserEndpoints
{
    public static IEndpointRouteBuilder MapUserEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Users");

        group.MapGet("/me", GetMe)
            .WithName("getMe")
            .WithSummary("Get the signed-in user's profile.");

        group.MapPatch("/me", UpdateMe)
            .WithName("updateMe")
            .WithSummary("Update the signed-in user's profile.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapDelete("/me", DeleteMe)
            .WithName("deleteMe")
            .WithSummary("Delete the signed-in user's account: upcoming walks cancelled, dogs, registrations, devices, memberships, blocks and sessions deleted; messages and reports kept without author. Allowed to a suspended account (the only write it may do).")
            .AllowWhileSuspended();

        group.MapGet("/users/{id:guid}", GetUser)
            .WithName("getUser")
            .WithSummary("Get a user's public profile: cover, about, interests, commune, member since, active recently, walks done and walk buddies, available carer profile, dogs, the summary of the published reviews received, friend count, the signed-in user's friendship state with them and, on another member's profile, the social proof. A hidden person answers like an unknown one.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    // Internal: the start-up warm-up runs this very query once so that EF Core compiles it before the first user does.
    internal static async Task<Results<Ok<MeResponse>, ProblemHttpResult>> GetMe(
        ClaimsPrincipal principal, UzuDbContext db, IOptions<AdminOptions> admin, HomeAreaGrid homeAreaGrid, CancellationToken cancellationToken)
    {
        var user = await db.Users.FindAsync([principal.GetUserId()], cancellationToken);
        return user is null
            ? Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.")
            : TypedResults.Ok(MeResponse.From(user, admin.Value, homeAreaGrid));
    }

    private static async Task<Results<Ok<MeResponse>, ProblemHttpResult>> UpdateMe(
        UpdateMeRequest request, ClaimsPrincipal principal, UzuDbContext db, IOptions<AdminOptions> admin, HomeAreaGrid homeAreaGrid, CancellationToken cancellationToken)
    {
        var user = await db.Users.FindAsync([principal.GetUserId()], cancellationToken);
        if (user is null)
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        if (request.DisplayName is not null)
        {
            user.DisplayName = request.DisplayName.Trim();
        }

        if (request.Bio is not null)
        {
            user.Bio = request.Bio.Trim();
        }

        if (request.InterestTags is not null)
        {
            user.InterestTags = [.. request.InterestTags];
        }

        if (request.ShowLastActive is { } showLastActive)
        {
            user.ShowLastActive = showLastActive;
        }

        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok(MeResponse.From(user, admin.Value, homeAreaGrid));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteMe(
        ClaimsPrincipal principal, AccountDeletion deletion, CancellationToken cancellationToken) =>
        await deletion.DeleteAsync(principal.GetUserId(), cancellationToken)
            ? TypedResults.NoContent()
            : Problems.Unauthorized(ErrorCodes.InvalidToken, "The account no longer exists.");

    private static async Task<Results<Ok<PublicUserResponse>, ProblemHttpResult>> GetUser(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        // One lookup for an unknown, a deleted and a hidden person: the three answers cannot differ (spec §4.4).
        var viewerId = principal.GetUserId();
        var user = await db.Users.AsNoTracking()
            .WhereNotHidden(db, viewerId, u => u.Id)
            .SingleOrDefaultAsync(u => u.Id == id, cancellationToken);
        if (user is null)
        {
            return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
        }

        var dogs = await db.Dogs.AsNoTracking().WithMembers().OwnedBy(id).OrderForDisplay().ToListAsync(cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);
        var carerProfile = await db.CarerProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == id, cancellationToken);

        // The buddies counted are those the person sees in their own list (hidden for them excluded, spec §4.5): the
        // count does not depend on who looks, so it tells the viewer nothing about who blocked whom.
        var now = timeProvider.GetUtcNow();
        var stats = new UserStatsResponse(
            await UserStats.CountWalksDoneAsync(db, id, now, cancellationToken),
            await UserStats.CountWalkBuddiesAsync(db, id, now, cancellationToken));

        // Friends as the viewer may see them (FriendQueries: suspended and hidden people excluded), the viewer's relation
        // with the person, and the social proof on another member's profile (spec §4.6).
        var reviews = await CareReviews.SummaryAsync(db, id, viewerId, cancellationToken);
        var friendCount = await FriendQueries.FriendIdsOf(db, id, viewerId).CountAsync(cancellationToken);
        var friendship = await FriendQueries.ViewAsync(db, viewerId, id, cancellationToken);
        var socialProof = await SocialProof.ForAsync(db, viewerId, id, now, cancellationToken);

        // « Écrire » or « Ajouter en ami »: the contact rules of conversations (V2 spec §4.13); false on one's own profile.
        var canMessage = await ContactRules.AreInContactAsync(db, viewerId, id, cancellationToken);
        return TypedResults.Ok(PublicUserResponse.From(
            user, UserActivity.Today(timeProvider), stats, carerProfile, dogs, hidden, viewerId, reviews, friendCount, friendship, socialProof, canMessage));
    }
}
