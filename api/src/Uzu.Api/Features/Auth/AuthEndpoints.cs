using Uzu.Api.Common;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Auth;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Auth;

public static class AuthEndpoints
{
    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder routes, bool includeDevSignIn)
    {
        var group = routes.MapGroup("/auth")
            .WithTags("Auth")
            .AllowAnonymous()
            .ProducesValidationProblem();

        group.MapPost("/apple", SignInWithApple)
            .WithName("signInWithApple")
            .WithSummary("Exchange an Apple identity token for a session; creates the account on first sign-in.")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapPost("/google", SignInWithGoogle)
            .WithName("signInWithGoogle")
            .WithSummary("Exchange a Google ID token for a session; creates the account on first sign-in.")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        // Not declared at all when disabled: the route then answers 404 like any unknown route, whatever
        // the body or the caller (a handler check would run after body binding and authentication).
        if (includeDevSignIn)
        {
            group.MapPost("/dev", SignInDev)
                .WithName("signInDev")
                .WithSummary("Session for a test account. Only available when Auth:AllowDevLogin is true (404 otherwise).")
                .ProducesProblem(StatusCodes.Status403Forbidden)
                .ProducesProblem(StatusCodes.Status404NotFound);
        }

        group.MapPost("/refresh", Refresh)
            .WithName("refreshSession")
            .WithSummary("Rotate the refresh token and get a new access token. A token just replaced is accepted again for a short grace period; any later reuse revokes its session.")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapPost("/logout", Logout)
            .WithName("logout")
            .WithSummary("Revoke a refresh token and the session it belongs to (every token rotated from the same sign-in).");

        return routes;
    }

    private static async Task<Results<Ok<SessionResponse>, ProblemHttpResult>> SignInWithApple(
        AppleSignInRequest request, IIdentityTokenValidator validator, SessionService sessions, CancellationToken cancellationToken)
    {
        var identity = await validator.ValidateAsync(IdentityProvider.Apple, request.IdentityToken, cancellationToken);
        return identity is null
            ? InvalidIdentityToken()
            : await sessions.SignInAsync(IdentityProvider.Apple, identity.Subject, identity.Email, request.DisplayName ?? identity.Name, cancellationToken);
    }

    private static async Task<Results<Ok<SessionResponse>, ProblemHttpResult>> SignInWithGoogle(
        GoogleSignInRequest request, IIdentityTokenValidator validator, SessionService sessions, CancellationToken cancellationToken)
    {
        var identity = await validator.ValidateAsync(IdentityProvider.Google, request.IdToken, cancellationToken);
        return identity is null
            ? InvalidIdentityToken()
            : await sessions.SignInAsync(IdentityProvider.Google, identity.Subject, identity.Email, identity.Name, cancellationToken);
    }

    private static async Task<Results<Ok<SessionResponse>, ProblemHttpResult>> SignInDev(
        DevSignInRequest request, SessionService sessions, CancellationToken cancellationToken) =>
        await sessions.SignInAsync(IdentityProvider.Dev, request.Subject.Trim(), request.Email?.Trim(), request.DisplayName, cancellationToken);

    private static Task<Results<Ok<SessionResponse>, ProblemHttpResult>> Refresh(
        RefreshTokenRequest request, SessionService sessions, CancellationToken cancellationToken) =>
        sessions.RefreshAsync(request.RefreshToken, cancellationToken);

    private static async Task<NoContent> Logout(
        RefreshTokenRequest request, SessionService sessions, CancellationToken cancellationToken)
    {
        await sessions.RevokeAsync(request.RefreshToken, cancellationToken);
        return TypedResults.NoContent();
    }

    private static ProblemHttpResult InvalidIdentityToken() =>
        Problems.Unauthorized(ErrorCodes.InvalidToken, "The identity token is invalid or expired.");
}
