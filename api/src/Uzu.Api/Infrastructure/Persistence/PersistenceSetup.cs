using Uzu.Api.Infrastructure.Http;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Infrastructure.Persistence;

public static class PersistenceSetup
{
    public const string ConnectionStringName = "Dogo";

    public static IServiceCollection AddUzuPersistence(this IServiceCollection services)
    {
        // Configuration is read lazily so test hosts can override the connection string.
        services.AddDbContext<UzuDbContext>((serviceProvider, options) =>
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
