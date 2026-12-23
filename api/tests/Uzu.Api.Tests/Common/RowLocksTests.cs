using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Common;

/// <summary>What <see cref="RowLocks"/> refuses before it sends anything: no database is reached here.</summary>
public sealed class RowLocksTests
{
    private static readonly Guid Id = Guid.NewGuid();

    public static TheoryData<string> Locks => [.. Calls.Keys];

    private static Dictionary<string, Func<UzuDbContext, RowLock, Task>> Calls { get; } = new()
    {
        ["user"] = (db, mode) => db.LockUserAsync(Id, mode, Ct),
        ["loaded user"] = (db, mode) => db.LockAndLoadUserAsync(Id, mode, Ct),
        ["users"] = (db, mode) => db.LockUsersAsync([Id], mode, Ct),
        ["loaded dog"] = (db, mode) => db.LockAndLoadDogAsync(Id, mode, Ct),
        ["dogs"] = (db, mode) => db.LockDogsAsync([Id], mode, Ct),
        ["walks"] = (db, mode) => db.LockWalksAsync([Id], mode, Ct),
        ["photo"] = (db, mode) => db.LockPhotoAsync(Id, mode, Ct),
        ["photos"] = (db, mode) => db.LockPhotosAsync([Id], mode, Ct),
        ["souvenir"] = (db, mode) => db.LockSouvenirAsync(Id, mode, Ct),
        ["organization"] = (db, mode) => db.LockOrganizationAsync(Id, mode, Ct),
    };

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [MemberData(nameof(Locks))]
    public async Task A_lock_outside_a_transaction_is_refused(string name)
    {
        await using var db = OfflineContext();

        var refusal = await Assert.ThrowsAsync<InvalidOperationException>(() => Calls[name](db, RowLock.Update));

        Assert.Equal("A row can only be locked inside a transaction.", refusal.Message);
    }

    [Fact]
    public async Task A_mode_without_statement_is_refused_instead_of_taking_another_lock()
    {
        await using var db = OfflineContext();

        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => db.LockWalksAsync([Id], RowLock.Share, Ct));
    }

    private static UzuDbContext OfflineContext() => new(
        new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql("Host=unused", npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options,
        TimeProvider.System);
}
