using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Users;

/// <summary>
/// The person's approximate area (spec §4.2, ADR 0047). The received position is snapped to its grid cell before
/// anything else; only the cell centre is written and returned. Nothing here logs the request.
/// </summary>
public static class HomeAreaEndpoints
{
    public static IEndpointRouteBuilder MapHomeAreaEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/me/home-area").WithTags("Users");

        group.MapPut("", SetMyHomeArea)
            .WithName("setMyHomeArea")
            .WithSummary("Set or replace the signed-in user's area: the position is rounded to the centre of its grid cell before anything is stored; returns the cell centre and the radius of the circle that contains the cell.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapDelete("", DeleteMyHomeArea)
            .WithName("deleteMyHomeArea")
            .WithSummary("Clear the signed-in user's area and its label; does nothing when there is none.")
            .ProducesProblem(StatusCodes.Status403Forbidden);

        return routes;
    }

    private static async Task<Results<Ok<HomeAreaResponse>, ProblemHttpResult>> SetMyHomeArea(
        HomeAreaRequest request, ClaimsPrincipal principal, UzuDbContext db, HomeAreaGrid grid, CancellationToken cancellationToken)
    {
        // The only use of the received position: nothing below this line can see it.
        var cell = grid.Snap(request.Latitude, request.Longitude);
        var center = Walk.CreatePoint(cell.Latitude, cell.Longitude);
        var label = request.Label.Trim();

        // One statement writes both columns, so that a concurrent DELETE cannot leave one without the other.
        var userId = principal.GetUserId();
        var updated = await db.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.HomeArea, center).SetProperty(u => u.HomeAreaLabel, label), cancellationToken);
        return updated == 0
            ? Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.")
            : TypedResults.Ok(new HomeAreaResponse(label, cell.Latitude, cell.Longitude, cell.RadiusMeters));
    }

    /// <summary>
    /// Clears the area and its label and, in the same transaction, turns "show me on the map" off
    /// (<c>CarerProfile.ShowOnMap</c> back to false, spec §4.2): no carer on the map without an area. The update of the
    /// user row locks it, which <c>PUT /me/carer-profile</c> waits for before reading the area. Care requests already
    /// published keep their copied cell.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteMyHomeArea(
        ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var updated = await db.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.HomeArea, (Point?)null).SetProperty(u => u.HomeAreaLabel, (string?)null), cancellationToken);
        if (updated == 0)
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        await db.CarerProfiles
            .Where(p => p.UserId == userId && p.ShowOnMap)
            .ExecuteUpdateAsync(set => set.SetProperty(p => p.ShowOnMap, false), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
