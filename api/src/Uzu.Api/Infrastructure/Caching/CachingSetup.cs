using Microsoft.Extensions.Caching.Hybrid;

namespace Uzu.Api.Infrastructure.Caching;

/// <summary>
/// The server-side cache: one <see cref="HybridCache"/> in memory only. No <c>IDistributedCache</c> is registered, so
/// there is no second level and each instance has its own entries; every entry is also marked
/// <see cref="HybridCacheEntryFlags.DisableDistributedCache"/> through <see cref="ServerCache.Options"/>, so adding Redis
/// later shares nothing by accident. Whatever is cached must be removed where the data changes
/// (<see cref="HybridCache.RemoveAsync(string, CancellationToken)"/>) and live at most <see cref="ServerCache.MaxLifetime"/>
/// when it decides who may do what.
/// </summary>
public static class CachingSetup
{
    public static IServiceCollection AddUzuCaching(this IServiceCollection services)
    {
        services.AddHybridCache();
        return services;
    }
}

/// <summary>Keys and lifetimes of the server cache, in one place so they are not scattered.</summary>
public static class ServerCache
{
    /// <summary>Longest lifetime of anything that decides who may do what (lock-out, visibility between members).</summary>
    public static readonly TimeSpan MaxLifetime = TimeSpan.FromSeconds(60);

    /// <summary>Options of an entry kept in memory for <paramref name="lifetime"/>, never in a second level.</summary>
    public static HybridCacheEntryOptions Options(TimeSpan lifetime) => new()
    {
        Expiration = lifetime,
        LocalCacheExpiration = lifetime,
        Flags = HybridCacheEntryFlags.DisableDistributedCache,
    };

    /// <summary>Status of an account, per user id (<see cref="Auth.AccountStatusCache"/>).</summary>
    public static string AccountStatus(Guid userId) => $"account-status:{userId:N}";
}
