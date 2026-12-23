using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Auth;

/// <summary>
/// Deletes the identity holds that have expired (ADR 0075). Called periodically by
/// <see cref="Infrastructure.Jobs.BackgroundJobsService"/>, also while the feature is off: what was stored must still go in time.
/// Tests call it with a controlled clock.
/// </summary>
/// <remarks>In batches taken with <c>FOR UPDATE SKIP LOCKED</c>, like <see cref="RefreshTokenPurgeJob"/>: safe with several instances.</remarks>
public sealed partial class IdentityHoldPurgeJob(UzuDbContext db, TimeProvider timeProvider, ILogger<IdentityHoldPurgeJob> logger)
{
    public const int BatchSize = 1000;

    /// <summary>Deletes the expired holds; returns how many were deleted.</summary>
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var deleted = 0;
        int batch;
        do
        {
            batch = await db.Database.ExecuteSqlAsync(
                $"""
                DELETE FROM identity_holds WHERE id IN (
                    SELECT id FROM identity_holds
                    WHERE expires_at <= {now}
                    LIMIT {BatchSize}
                    FOR UPDATE SKIP LOCKED)
                """,
                cancellationToken);
            deleted += batch;
        }
        while (batch == BatchSize);

        if (deleted > 0)
        {
            LogPurged(deleted);
        }

        return deleted;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Purged {Count} expired identity holds")]
    private partial void LogPurged(int count);
}
