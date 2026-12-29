using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Infrastructure.Persistence;

/// <summary>Strength of a row lock (PostgreSQL <c>SELECT … FOR …</c>), from the strongest to the weakest.</summary>
internal enum RowLock
{
    /// <summary><c>FOR UPDATE</c>: waits for every other lock on the row, those of foreign-key checks included.</summary>
    Update,

    /// <summary>
    /// <c>FOR NO KEY UPDATE</c>: one writer at a time, while rows that reference this one can still be inserted (their
    /// foreign-key check takes <see cref="KeyShare"/>).
    /// </summary>
    NoKeyUpdate,

    /// <summary><c>FOR SHARE</c>: the row cannot change nor be deleted; several transactions may hold it together.</summary>
    Share,

    /// <summary><c>FOR KEY SHARE</c>: the row cannot be deleted, but may change; what a foreign-key check takes.</summary>
    KeyShare,
}

/// <summary>
/// The row locks shared by the writes of several features. A lock lasts until the current transaction ends, so each method
/// refuses to run outside one: the lock would be released at once and protect nothing. What is read after the lock is what
/// the transactions it waited for have committed.
/// </summary>
/// <remarks>
/// <para>
/// <b>Lock order</b> (ADR 0037, ADR 0078, V2 spec §4.11): accounts, care requests, dogs, walks, organisations, change
/// requests of organisations; several rows of one table by increasing id. A write that takes them in another order can
/// deadlock with the others. A change request has no lock method here: whoever changes one holds its organisation's lock.
/// </para>
/// <para>
/// The mode is chosen by each caller; the modes written here for a table are those in use. The clause cannot be a SQL
/// parameter, so each mode is a complete statement: add one here rather than building the text.
/// </para>
/// <para>
/// Locks that filter or read differently, or that a single feature takes, stay there: <c>WalkQueries.LockWalkAsync</c>,
/// <c>RegistrationRules</c>, <c>CareRules.LockRequestsAsync</c>, <c>PhotoQueries.LockFileNamesAsync</c>,
/// <c>ConversationWrites.LockAccountsAsync</c>, and the purge jobs (<c>SKIP LOCKED</c>), among others.
/// </para>
/// </remarks>
internal static class RowLocks
{
    /// <summary>Locks an account; false when it no longer exists.</summary>
    public static async Task<bool> LockUserAsync(this UzuDbContext db, Guid userId, RowLock mode, CancellationToken cancellationToken)
    {
        var locked = await db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM users WHERE id = {userId} FOR UPDATE",
                RowLock.NoKeyUpdate => $"SELECT id AS \"Value\" FROM users WHERE id = {userId} FOR NO KEY UPDATE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);
        return locked.Count == 1;
    }

    /// <summary>Locks an account and loads it, tracked; null when it no longer exists.</summary>
    public static async Task<User?> LockAndLoadUserAsync(this UzuDbContext db, Guid userId, RowLock mode, CancellationToken cancellationToken)
    {
        db.RequireTransaction();
        var users = await db.Users
            .FromSql(mode switch
            {
                RowLock.Update => $"SELECT * FROM users WHERE id = {userId} FOR UPDATE",
                RowLock.NoKeyUpdate => $"SELECT * FROM users WHERE id = {userId} FOR NO KEY UPDATE",
                _ => throw NotWritten(mode),
            })
            .ToListAsync(cancellationToken);
        return users.SingleOrDefault();
    }

    /// <summary>Locks these accounts by increasing id; returns the ids that still exist.</summary>
    public static Task<List<Guid>> LockUsersAsync(this UzuDbContext db, Guid[] userIds, RowLock mode, CancellationToken cancellationToken) =>
        db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM users WHERE id = ANY({userIds}) ORDER BY id FOR UPDATE",
                RowLock.NoKeyUpdate => $"SELECT id AS \"Value\" FROM users WHERE id = ANY({userIds}) ORDER BY id FOR NO KEY UPDATE",
                RowLock.KeyShare => $"SELECT id AS \"Value\" FROM users WHERE id = ANY({userIds}) ORDER BY id FOR KEY SHARE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);

    /// <summary>Locks a dog and loads it, tracked, without its humans; null when it no longer exists.</summary>
    public static async Task<Dog?> LockAndLoadDogAsync(this UzuDbContext db, Guid dogId, RowLock mode, CancellationToken cancellationToken)
    {
        db.RequireTransaction();
        var dogs = await db.Dogs
            .FromSql(mode switch
            {
                RowLock.Update => $"SELECT * FROM dogs WHERE id = {dogId} FOR UPDATE",
                _ => throw NotWritten(mode),
            })
            .ToListAsync(cancellationToken);
        return dogs.SingleOrDefault();
    }

    /// <summary>Locks these dogs by increasing id; returns the ids that still exist.</summary>
    public static Task<List<Guid>> LockDogsAsync(this UzuDbContext db, Guid[] dogIds, RowLock mode, CancellationToken cancellationToken) =>
        db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM dogs WHERE id = ANY({dogIds}) ORDER BY id FOR UPDATE",
                RowLock.Share => $"SELECT id AS \"Value\" FROM dogs WHERE id = ANY({dogIds}) ORDER BY id FOR SHARE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);

    /// <summary>Locks these walks by increasing id; returns the ids that still exist.</summary>
    public static Task<List<Guid>> LockWalksAsync(this UzuDbContext db, Guid[] walkIds, RowLock mode, CancellationToken cancellationToken) =>
        db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM walks WHERE id = ANY({walkIds}) ORDER BY id FOR UPDATE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);

    /// <summary>Locks a photo; false when it no longer exists.</summary>
    public static async Task<bool> LockPhotoAsync(this UzuDbContext db, Guid photoId, RowLock mode, CancellationToken cancellationToken)
    {
        var locked = await db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM photos WHERE id = {photoId} FOR UPDATE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);
        return locked.Count == 1;
    }

    /// <summary>Locks these photos by increasing id; returns the ids that still exist.</summary>
    public static Task<List<Guid>> LockPhotosAsync(this UzuDbContext db, Guid[] photoIds, RowLock mode, CancellationToken cancellationToken) =>
        db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM photos WHERE id = ANY({photoIds}) ORDER BY id FOR UPDATE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);

    /// <summary>Locks a souvenir; false when it no longer exists.</summary>
    public static async Task<bool> LockSouvenirAsync(this UzuDbContext db, Guid souvenirId, RowLock mode, CancellationToken cancellationToken)
    {
        var locked = await db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM souvenirs WHERE id = {souvenirId} FOR UPDATE",
                RowLock.KeyShare => $"SELECT id AS \"Value\" FROM souvenirs WHERE id = {souvenirId} FOR KEY SHARE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);
        return locked.Count == 1;
    }

    /// <summary>Locks an organisation; false when it no longer exists.</summary>
    public static async Task<bool> LockOrganizationAsync(this UzuDbContext db, Guid organizationId, RowLock mode, CancellationToken cancellationToken)
    {
        var locked = await db.LockIdsAsync(
            mode switch
            {
                RowLock.Update => $"SELECT id AS \"Value\" FROM organizations WHERE id = {organizationId} FOR UPDATE",
                _ => throw NotWritten(mode),
            },
            cancellationToken);
        return locked.Count == 1;
    }

    /// <summary>Runs a lock statement that returns the ids of the rows it locked, inside the current transaction.</summary>
    private static async Task<List<Guid>> LockIdsAsync(this UzuDbContext db, FormattableString statement, CancellationToken cancellationToken)
    {
        db.RequireTransaction();
        return await db.Database.SqlQuery<Guid>(statement).ToListAsync(cancellationToken);
    }

    private static void RequireTransaction(this UzuDbContext db)
    {
        if (db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException("A row can only be locked inside a transaction.");
        }
    }

    private static ArgumentOutOfRangeException NotWritten(RowLock mode) =>
        new(nameof(mode), mode, "No statement is written for this lock mode on this table: add it to RowLocks.");
}
