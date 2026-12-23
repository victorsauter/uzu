using System.Net;
using System.Text;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;

namespace Uzu.Api.Tests.Common;

/// <summary>
/// The errors the pipeline answers by itself, without a handler: still RFC 9457 problems with a stable code (ADR 0013).
/// The others (400, 401, 404, 500) are in <see cref="ErrorHandlingTests"/>.
/// </summary>
public sealed class GenericProblemTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    [Fact]
    public async Task A_body_that_is_not_json_returns_an_unsupported_media_type_problem()
    {
        var (client, _) = await SignedInAsync();

        var response = await client.PostAsync("/api/v1/dogs", new StringContent("Rex", Encoding.UTF8, "text/plain"), Ct);

        await AssertProblemAsync(response, HttpStatusCode.UnsupportedMediaType, "request.unsupported_media_type");
    }

    [Fact]
    public async Task A_method_the_route_does_not_have_returns_a_method_not_allowed_problem()
    {
        var (client, _) = await SignedInAsync();

        var response = await client.DeleteAsync("/api/v1/search", Ct);

        await AssertProblemAsync(response, HttpStatusCode.MethodNotAllowed, "method_not_allowed");
    }

    [Fact]
    public async Task A_refused_authorization_policy_returns_a_forbidden_problem()
    {
        // No route has a policy beyond « signed in »: admin routes answer admin.forbidden themselves (AdminTests). This is
        // what a policy added later would answer, so the test host makes the fallback policy impossible to meet.
        await using var host = new UzuApiFactory(Fixture.ConnectionString, configureServices: services =>
            services.PostConfigure<AuthorizationOptions>(options => options.FallbackPolicy =
                new AuthorizationPolicyBuilder().RequireAuthenticatedUser().RequireClaim("nobody-has-this-claim").Build()));
        var session = await SignInDevAsync();
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.AccessToken);

        var response = await client.GetAsync("/api/v1/me", Ct);

        await AssertProblemAsync(response, HttpStatusCode.Forbidden, "auth.forbidden");
    }

    [Fact]
    public async Task Health_returns_a_problem_when_the_database_cannot_be_reached()
    {
        // Nothing listens on port 1: the connection is refused at once.
        await using var host = new UzuApiFactory("Host=127.0.0.1;Port=1;Database=dogo;Username=dogo;Password=dogo;Timeout=5");

        var response = await host.CreateClient().GetAsync("/api/v1/health", Ct);

        await AssertProblemAsync(response, HttpStatusCode.ServiceUnavailable, "health.database_unavailable");
    }
}
