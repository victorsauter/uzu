using Uzu.Api.Infrastructure.Http;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Infrastructure.Persistence;

public static class PersistenceSetup
{
    public const string ConnectionStringName = "Dogo";

    public static IServiceCollection AddUzuPersistence(this IServiceCollection services)
    {
        // Pooled: a context is taken from a pool and reset when the request ends, instead of being built (service
        // lookups, options, change tracker) for each request. Safe because UzuDbContext holds no state of its own: its
        // only dependencies are the options and the singleton TimeProvider (see the class), and the request timing
        // interceptor is a singleton that finds the request through IHttpContextAccessor, not through the context.
        // Pooled options are built once, from the root provider: nothing scoped may be used here.
        // Configuration is read lazily so test hosts can override the connection string.
        services.AddDbContextPool<UzuDbContext>((serviceProvider, options) =>
        {
            var connectionString = serviceProvider.GetRequiredService<IConfiguration>().GetConnectionString(ConnectionStringName);
            options
                .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
                .UseSnakeCaseNamingConvention()
                // Counts the commands of the current request when the request timing is on (RequestTiming.cs).
                .AddInterceptors(serviceProvider.GetRequiredService<RequestTimingInterceptor>());
        });
        return services;
    }

    /// <summary>Applies pending migrations. Called at startup in Development only.</summary>
    public static async Task MigrateDatabaseAsync(this WebApplication app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        await db.Database.MigrateAsync();
    }
}
