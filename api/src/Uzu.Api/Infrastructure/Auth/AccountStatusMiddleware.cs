using Uzu.Api.Common;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Http;
using Microsoft.AspNetCore.Authorization;

namespace Uzu.Api.Infrastructure.Auth;

/// <summary>
/// Checks the account behind every authenticated request, through <see cref="AccountStatusCache"/> (read from the database at
/// most once a minute per account, and forgotten at once when the account is suspended, reinstated or deleted), so that
/// changes take effect at once rather than when the 15-minute access token expires:
/// <list type="bullet">
/// <item>an account that no longer exists (deleted, spec §4.8) gets 401 <c>auth.invalid_token</c>
/// on every endpoint;</item>
/// <item>every write (any method other than GET, HEAD, OPTIONS) of a suspended account gets 403
/// <c>account.suspended</c> (spec §1); reads stay possible, and so do the endpoints marked
/// <see cref="AccountStatusEndpointExtensions.AllowWhileSuspended{TBuilder}"/> (deleting one's
/// account, ADR 0036).</item>
/// <item>the day of the account's last activity (<c>User.LastActiveOn</c>, V2 spec §4.5) is written at most once a day,
/// when the account is read from the database (see <see cref="AccountStatusCache"/>).</item>
/// </list>
/// Applies to every endpoint not marked anonymous, so new features get it for free.
/// </summary>
public sealed class AccountStatusMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, AccountStatusCache accounts)
    {
        var endpoint = context.GetEndpoint();
        if (endpoint?.Metadata.GetMetadata<IAllowAnonymous>() is null
            && context.User.TryGetUserId() is { } userId)
        {
            var account = await accounts.GetAsync(
                userId, context.Features.Get<RequestTimingMetrics>(), context.RequestAborted);
            if (!account.Exists)
            {
                await Problems.Unauthorized(ErrorCodes.InvalidToken, "The account no longer exists.").ExecuteAsync(context);
                return;
            }

            if (account.Status == UserStatus.Suspended
                && IsWrite(context.Request.Method)
                && endpoint?.Metadata.GetMetadata<AllowWhileSuspendedMetadata>() is null)
            {
                await Problems.AccountSuspended().ExecuteAsync(context);
                return;
            }
        }

        await next(context);
    }

    private static bool IsWrite(string method) =>
        !HttpMethods.IsGet(method) && !HttpMethods.IsHead(method) && !HttpMethods.IsOptions(method);
}

/// <summary>Marks an endpoint that a suspended account may still call to write.</summary>
public sealed class AllowWhileSuspendedMetadata;

public static class AccountStatusEndpointExtensions
{
    /// <summary>
    /// Lets a suspended account call this endpoint (ADR 0036). Only for deleting one's own
    /// account: the right to erasure outlives a suspension.
    /// </summary>
    public static TBuilder AllowWhileSuspended<TBuilder>(this TBuilder builder)
        where TBuilder : IEndpointConventionBuilder =>
        builder.WithMetadata(new AllowWhileSuspendedMetadata());
}
