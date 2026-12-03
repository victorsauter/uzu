using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Users;

/// <summary>
/// The signed-in user's « Je peux garder des chiens » block (V2 spec §4.5, ADR 0053) and their walk buddies.
/// </summary>
public static class CarerProfileEndpoints
{
    public const int DefaultWalkBuddiesLimit = 20;
    public const int MaxWalkBuddiesLimit = 50;

    public static IEndpointRouteBuilder MapCarerProfileEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/me").WithTags("Users");

        group.MapGet("/carer-profile", GetMyCarerProfile)
            .WithName("getMyCarerProfile")
            .WithSummary("Get the signed-in user's carer profile; an empty one (isAvailable false, updatedAt null) when there is none.");

        group.MapPut("/carer-profile", PutMyCarerProfile)
            .WithName("putMyCarerProfile")
            .WithSummary("Create or entirely replace the signed-in user's carer profile. Available requires at least one care kind and one accepted size; showOnMap requires an area (409 carer.home_area_required).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/carer-profile", DeleteMyCarerProfile)
            .WithName("deleteMyCarerProfile")
            .WithSummary("Delete the signed-in user's carer profile; does nothing when there is none.")
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/walk-buddies", GetMyWalkBuddies)
            .WithName("getMyWalkBuddies")
            .WithSummary("List the humans the signed-in user did walks with (walks started and not cancelled), most shared walks first; hidden people excluded.")
            .ProducesValidationProblem();

        return routes;
    }

    private static async Task<Ok<CarerProfileResponse>> GetMyCarerProfile(
        ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var profile = await db.CarerProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId, cancellationToken);
        return TypedResults.Ok(profile is null ? CarerProfileResponse.Empty : CarerProfileResponse.From(profile));
    }

    private static async Task<Results<Ok<CarerProfileResponse>, ProblemHttpResult>> PutMyCarerProfile(
        CarerProfileRequest request, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var careKinds = (request.CareKinds ?? []).Distinct().Order().ToList();
        var acceptedSizes = (request.AcceptedSizes ?? []).Distinct().Order().ToList();
        if (request.IsAvailable && (careKinds.Count == 0 || acceptedSizes.Count == 0))
        {
            var errors = new Dictionary<string, string[]>();
            if (careKinds.Count == 0)
            {
                errors["careKinds"] = ["At least one care kind is required when available."];
            }

            if (acceptedSizes.Count == 0)
            {
                errors["acceptedSizes"] = ["At least one accepted size is required when available."];
            }

            return Problems.Validation(errors);
        }

        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        // The user row lock serialises this with DELETE /me/home-area, which clears the area and turns showOnMap off
        // in one transaction: the area is read again once that one has committed, so a carer can never end up shown on
        // the map without an area. FOR NO KEY UPDATE, like the suspension, so that it does not wait on foreign-key checks.
        var user = (await db.Users.FromSql($"SELECT * FROM users WHERE id = {userId} FOR NO KEY UPDATE").ToListAsync(cancellationToken))
            .SingleOrDefault();
        if (user is null)
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        if (request.ShowOnMap && user.HomeArea is null)
        {
            return Problems.Conflict(ErrorCodes.CarerHomeAreaRequired, "Showing oneself on the map requires an area.");
        }

        var profile = await db.CarerProfiles.SingleOrDefaultAsync(p => p.UserId == userId, cancellationToken);
        if (profile is null)
        {
            profile = new CarerProfile { UserId = userId };
            db.CarerProfiles.Add(profile);
        }

        profile.IsAvailable = request.IsAvailable;
        profile.ShowOnMap = request.ShowOnMap;
        profile.CareKinds = careKinds;
        profile.Places = (request.Places ?? []).Distinct().Order().ToList();
        profile.AcceptedSizes = acceptedSizes;
        profile.Housing = request.Housing;
        profile.HasEnclosedGarden = request.HasEnclosedGarden;
        profile.OtherAnimals = request.OtherAnimals?.Trim() ?? "";
        profile.UsualDays = (request.UsualDays ?? []).Distinct().OrderBy(d => ((int)d + 6) % 7).ToList();
        profile.Note = request.Note?.Trim() ?? "";

        // PostgreSQL stores microseconds: truncate so that the response equals what is read back later.
        var now = timeProvider.GetUtcNow();
        profile.UpdatedAt = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMicrosecond));

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(CarerProfileResponse.From(profile));
    }

    private static async Task<NoContent> DeleteMyCarerProfile(
        ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await db.CarerProfiles.Where(p => p.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<List<WalkBuddyResponse>>> GetMyWalkBuddies(
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        [Range(1, MaxWalkBuddiesLimit)] int limit = DefaultWalkBuddiesLimit)
    {
        var userId = principal.GetUserId();
        var buddies = await UserStats.WalkBuddiesOf(db, userId, timeProvider.GetUtcNow())
            .Join(db.Users, b => b.UserId, u => u.Id, (b, u) => new { Buddy = b, User = u })
            .OrderByDescending(x => x.Buddy.SharedWalks)
            .ThenByDescending(x => x.Buddy.LastSharedWalk)
            .ThenBy(x => x.User.Id)
            .Take(limit)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(buddies.Select(x => new WalkBuddyResponse(UserSummaryResponse.From(x.User), x.Buddy.SharedWalks)).ToList());
    }
}
