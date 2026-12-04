using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Photos;

/// <summary>
/// A file of a former profile cover (original or variant) still to erase from the storage (V2 spec §4.1, ADR 0069). The
/// migration <c>RemoveProfileCover</c> fills this table from the cover columns of <c>users</c> and clears them in the same
/// transaction; <see cref="CoverFileErasureJob"/> erases each file and then deletes its row.
/// </summary>
public sealed class CoverFileErasure
{
    /// <summary>File name in <see cref="IPhotoStorage"/>.</summary>
    public string FileName { get; set; } = "";
}

internal sealed class CoverFileErasureConfiguration : IEntityTypeConfiguration<CoverFileErasure>
{
    public void Configure(EntityTypeBuilder<CoverFileErasure> builder)
    {
        builder.ToTable("cover_file_erasures");
        builder.HasKey(e => e.FileName);
        builder.Property(e => e.FileName).HasMaxLength(64);
    }
}

/// <summary>
/// Erases the files of the former profile covers queued in <see cref="CoverFileErasure"/> (V2 spec §4.1, ADR 0069), with
/// whatever storage is configured (disk or bucket). Called by <see cref="Infrastructure.Jobs.BackgroundJobsService"/> at
/// its first interval after a start, then with the purges; tests call it directly.
/// </summary>
/// <remarks>
/// <para>
/// Nothing reaches a queued file any more: the migration that queued it cleared the cover columns in the same transaction.
/// A row is deleted only once its file is gone: the storage is asked to delete it, then read again, and the row stays when the
/// file is still there or the storage failed (<see cref="IPhotoStorage.DeleteAsync"/> does not report a failure), so that a
/// later run tries again. Erasing a file twice is harmless, so the job is idempotent: interrupted, run again, or run by
/// several instances at once, it ends with every file gone and an empty table. A name the storage could never hold
/// (not a <see cref="PhotoFileNames"/>) has no file to erase: its row is just deleted.
/// </para>
/// <para>The log gives counts only, never a name.</para>
/// </remarks>
public sealed partial class CoverFileErasureJob(UzuDbContext db, IPhotoStorage storage, ILogger<CoverFileErasureJob> logger)
{
    public const int BatchSize = 100;

    /// <summary>Erases the queued files; returns how many were erased (rows deleted). Those still there stay queued.</summary>
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var erased = 0;
        List<string> failed = [];
        while (true)
        {
            var names = await db.CoverFileErasures
                .Where(e => !failed.Contains(e.FileName))
                .OrderBy(e => e.FileName)
                .Select(e => e.FileName)
                .Take(BatchSize)
                .ToListAsync(cancellationToken);
            if (names.Count == 0)
            {
                break;
            }

            foreach (var name in names)
            {
                if (await EraseAsync(name, cancellationToken))
                {
                    await db.CoverFileErasures.Where(e => e.FileName == name).ExecuteDeleteAsync(cancellationToken);
                    erased++;
                }
                else
                {
                    failed.Add(name);
                }
            }
        }

        if (erased > 0)
        {
            LogErased(erased);
        }

        if (failed.Count > 0)
        {
            LogLeft(failed.Count);
        }

        return erased;
    }

    /// <summary>Deletes the file and checks that it is gone; false when it is still there or the storage failed.</summary>
    private async Task<bool> EraseAsync(string fileName, CancellationToken cancellationToken)
    {
        if (!PhotoFileNames.IsValid(fileName))
        {
            return true;
        }

        try
        {
            await storage.DeleteAsync(fileName, cancellationToken);
            await using var left = await storage.OpenReadAsync(fileName, cancellationToken);
            return left is null;
        }
        catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            LogFailed(e.GetType().Name);
            return false;
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Erased {Count} files of former profile covers")]
    private partial void LogErased(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "{Count} files of former profile covers are still in the storage; they are tried again at the next purge")]
    private partial void LogLeft(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "A file of a former profile cover could not be erased ({Error}); it is tried again later")]
    private partial void LogFailed(string error);
}
