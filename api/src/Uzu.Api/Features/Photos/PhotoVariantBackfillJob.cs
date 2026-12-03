using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Photos;

/// <summary>Settings of <see cref="PhotoVariantBackfillJob"/>, section <c>Photos:Backfill</c>.</summary>
public sealed class PhotoBackfillOptions
{
    public const string SectionName = "Photos:Backfill";

    /// <summary>Whether the scheduled jobs run the backfill; off, older photos keep no variant and no placeholder.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Photos handled at most per run (one run per <c>BackgroundJobs:Interval</c>, a minute by default).</summary>
    public int PhotosPerRun { get; set; } = 10;

    /// <summary>Pause after each photo, so that the backfill never holds the processor or the storage for long.</summary>
    public TimeSpan Pause { get; set; } = TimeSpan.FromSeconds(1);
}

/// <summary>What one run of <see cref="PhotoVariantBackfillJob"/> did.</summary>
/// <param name="Produced">Photos that got their variant (and placeholder) from their file.</param>
/// <param name="Unrecoverable">Photos whose file is missing or does not decode: their variant column names the original, so they are not tried again.</param>
/// <param name="Skipped">Photos left for a later run: the storage failed, or the row changed meanwhile (replaced, deleted, done by another instance).</param>
/// <param name="Finished">
/// True when the run found nothing left to do, or only photos whose storage read failed in two passes in a row: the scheduler
/// stops calling the job until the next start.
/// </param>
public sealed record PhotoBackfillResult(int Produced, int Unrecoverable, int Skipped, bool Finished);

/// <summary>
/// What <see cref="PhotoVariantBackfillJob"/> remembers between its runs, in the memory of this process (singleton): the
/// photos whose storage read failed during the current pass, which the next runs of that pass leave aside so that they
/// cannot hold back the others. A pass ends when a run finds nothing left but them: the next pass tries them again, and
/// when two passes in a row end with failures and nothing done, the job stops until the next start. Lost at restart, on
/// purpose: a restart tries every photo again.
/// </summary>
public sealed class PhotoBackfillState
{
    private readonly Lock _gate = new();
    private readonly HashSet<(PhotoVariantBackfillJob.Kind Kind, Guid Id)> _failed = [];
    private bool _progress;
    private int _passesWithoutProgress;

    /// <summary>How a pass ended.</summary>
    internal enum PassEnd
    {
        /// <summary>No failure left: the backfill is done.</summary>
        Done,

        /// <summary>A new pass starts and tries the failed photos again.</summary>
        Retry,

        /// <summary>Two passes in a row ended with failures and nothing done: stop until the next start.</summary>
        GiveUp,
    }

    /// <summary>The ids of the photos of this kind left aside for the rest of the pass.</summary>
    internal Guid[] FailedIds(PhotoVariantBackfillJob.Kind kind)
    {
        lock (_gate)
        {
            return _failed.Where(f => f.Kind == kind).Select(f => f.Id).ToArray();
        }
    }

    internal void Failed(PhotoVariantBackfillJob.Kind kind, Guid id)
    {
        lock (_gate)
        {
            _failed.Add((kind, id));
        }
    }

    /// <summary>A photo got its variant, or was marked as without a usable original.</summary>
    internal void Progressed()
    {
        lock (_gate)
        {
            _progress = true;
        }
    }

    /// <summary>Ends the current pass (a run found nothing left but the failed photos); <paramref name="failed"/>: how many failed.</summary>
    internal PassEnd EndPass(out int failed)
    {
        lock (_gate)
        {
            failed = _failed.Count;
            _passesWithoutProgress = failed == 0 || _progress ? 0 : _passesWithoutProgress + 1;
            var end = failed == 0 ? PassEnd.Done : _passesWithoutProgress >= 2 ? PassEnd.GiveUp : PassEnd.Retry;
            _failed.Clear();
            _progress = false;
            if (end != PassEnd.Retry)
            {
                _passesWithoutProgress = 0;
            }

            return end;
        }
    }
}

/// <summary>
/// Produces the variant and the placeholder (<see cref="PhotoVariants"/>) of the photos stored before they existed: the
/// avatars, covers and dog photos whose variant column is null, and the <see cref="Photo"/> rows (neither removed nor
/// purged) without a small thumbnail. Called by <see cref="Infrastructure.Jobs.BackgroundJobsService"/> at every interval
/// until a run finds nothing left; tests call it directly.
/// </summary>
/// <remarks>
/// <para>
/// <b>Gentle.</b> At most <see cref="PhotoBackfillOptions.PhotosPerRun"/> photos per run, one at a time, through the same
/// one-at-a-time gate as uploads (<see cref="PhotoProcessor"/>), with <see cref="PhotoBackfillOptions.Pause"/> after each.
/// An avatar, a cover or a dog photo is decoded from its original at the smallest size that covers the variant; a
/// <see cref="Photo"/> from its 640 px thumbnail.
/// </para>
/// <para>
/// <b>Safe.</b> The variant file is stored first, then written with a conditional update: only if the row still names the
/// same original and still has no variant. Otherwise (the photo was replaced or deleted meanwhile, the account or the dog
/// is gone, another instance was faster) the update changes nothing and the file just stored is erased. No lock is held
/// while an image is processed, so uploads never wait for the backfill; several instances may handle the same photo in
/// the same minute, a bounded waste, never a lost or orphaned file. Interrupted at any point, the photo is simply done
/// at a later run: idempotent.
/// </para>
/// <para>
/// <b>Unrecoverable photos.</b> An original that is missing from the storage or does not decode cannot give a variant: the
/// variant column then takes the original's own name (the thumbnail's for a <see cref="Photo"/>) and the placeholder stays
/// null, so the photo is not tried again at every run. A storage error (unreachable bucket) is not such a case: the
/// photo is left aside for the rest of the pass, so that the next runs reach the photos after it, and tried again in
/// the next pass (<see cref="PhotoBackfillState"/>). When two passes in a row end with only such photos and nothing done,
/// the job reports itself finished (warning with their count) and they are tried again after the next start. The log
/// gives counts only, never a name.
/// </para>
/// </remarks>
public sealed partial class PhotoVariantBackfillJob(
    UzuDbContext db,
    IPhotoStorage storage,
    IOptions<PhotoProcessingOptions> processing,
    IOptions<PhotoBackfillOptions> options,
    PhotoBackfillState state,
    TimeProvider timeProvider,
    ILogger<PhotoVariantBackfillJob> logger)
{
    /// <summary>The four kinds of photo with a variant.</summary>
    internal enum Kind
    {
        Avatar,
        Cover,
        DogPhoto,
        Gallery,
    }

    /// <summary>A photo to do: its row, the file to decode, and the original its row must still name.</summary>
    private sealed record Candidate(Kind Kind, Guid Id, string Source, string Original);

    public async Task<PhotoBackfillResult> RunAsync(CancellationToken cancellationToken)
    {
        var settings = options.Value;
        if (!settings.Enabled)
        {
            return new PhotoBackfillResult(0, 0, 0, Finished: true);
        }

        var limit = Math.Max(1, settings.PhotosPerRun);
        var candidates = await CandidatesAsync(limit, cancellationToken);
        if (candidates.Count == 0)
        {
            // Nothing left but the photos whose read failed in this pass (left aside so that they cannot hold back the
            // others): end the pass, and either try them again in a new one or stop until the next start.
            switch (state.EndPass(out var failed))
            {
                case PhotoBackfillState.PassEnd.Done:
                    return new PhotoBackfillResult(0, 0, 0, Finished: true);
                case PhotoBackfillState.PassEnd.GiveUp:
                    LogGaveUp(failed);
                    return new PhotoBackfillResult(0, 0, 0, Finished: true);
                default:
                    candidates = await CandidatesAsync(limit, cancellationToken);
                    if (candidates.Count == 0)
                    {
                        return new PhotoBackfillResult(0, 0, 0, Finished: true);
                    }

                    break;
            }
        }

        var processor = new PhotoProcessor(processing.Value);
        int produced = 0, unrecoverable = 0, skipped = 0;
        foreach (var candidate in candidates)
        {
            switch (await BackfillAsync(processor, candidate, cancellationToken))
            {
                case Outcome.Produced:
                    produced++;
                    state.Progressed();
                    break;
                case Outcome.Unrecoverable:
                    unrecoverable++;
                    state.Progressed();
                    break;
                case Outcome.ReadFailed:
                    skipped++;
                    state.Failed(candidate.Kind, candidate.Id);
                    break;
                default:
                    skipped++;
                    break;
            }

            if (settings.Pause > TimeSpan.Zero)
            {
                await Task.Delay(settings.Pause, timeProvider, cancellationToken);
            }
        }

        LogRun(produced, unrecoverable, skipped);
        return new PhotoBackfillResult(produced, unrecoverable, skipped, Finished: false);
    }

    /// <summary>
    /// Up to <paramref name="limit"/> photos to do: avatars first, then covers, dog photos and <see cref="Photo"/> rows; those
    /// whose read failed in the current pass are left aside (<see cref="PhotoBackfillState"/>).
    /// </summary>
    private async Task<List<Candidate>> CandidatesAsync(int limit, CancellationToken cancellationToken)
    {
        var candidates = new List<Candidate>(limit);
        if (candidates.Count < limit)
        {
            var failed = state.FailedIds(Kind.Avatar);
            candidates.AddRange((await db.Users.AsNoTracking()
                    .Where(u => u.PhotoFileName != null && u.PhotoThumbnailFileName == null && !failed.Contains(u.Id))
                    .OrderBy(u => u.Id)
                    .Select(u => new { u.Id, u.PhotoFileName })
                    .Take(limit - candidates.Count)
                    .ToListAsync(cancellationToken))
                .Select(u => new Candidate(Kind.Avatar, u.Id, u.PhotoFileName!, u.PhotoFileName!)));
        }

        if (candidates.Count < limit)
        {
            var failed = state.FailedIds(Kind.Cover);
            candidates.AddRange((await db.Users.AsNoTracking()
                    .Where(u => u.CoverPhotoFileName != null && u.CoverThumbnailFileName == null && !failed.Contains(u.Id))
                    .OrderBy(u => u.Id)
                    .Select(u => new { u.Id, u.CoverPhotoFileName })
                    .Take(limit - candidates.Count)
                    .ToListAsync(cancellationToken))
                .Select(u => new Candidate(Kind.Cover, u.Id, u.CoverPhotoFileName!, u.CoverPhotoFileName!)));
        }

        if (candidates.Count < limit)
        {
            var failed = state.FailedIds(Kind.DogPhoto);
            candidates.AddRange((await db.Dogs.AsNoTracking()
                    .Where(d => d.PhotoFileName != null && d.PhotoThumbnailFileName == null && !failed.Contains(d.Id))
                    .OrderBy(d => d.Id)
                    .Select(d => new { d.Id, d.PhotoFileName })
                    .Take(limit - candidates.Count)
                    .ToListAsync(cancellationToken))
                .Select(d => new Candidate(Kind.DogPhoto, d.Id, d.PhotoFileName!, d.PhotoFileName!)));
        }

        if (candidates.Count < limit)
        {
            var failed = state.FailedIds(Kind.Gallery);
            candidates.AddRange((await db.Photos.AsNoTracking()
                    .Where(p => p.SmallThumbnailFileName == null && p.RemovedAt == null && p.PurgedAt == null && !failed.Contains(p.Id))
                    .OrderBy(p => p.Id)
                    .Select(p => new { p.Id, p.FileName, p.ThumbnailFileName })
                    .Take(limit - candidates.Count)
                    .ToListAsync(cancellationToken))
                .Select(p => new Candidate(Kind.Gallery, p.Id, p.ThumbnailFileName, p.FileName)));
        }

        return candidates;
    }

    private enum Outcome
    {
        Produced,
        Unrecoverable,

        /// <summary>The row changed meanwhile: nothing written.</summary>
        Skipped,

        /// <summary>The storage failed to read the source: left aside for the rest of the pass.</summary>
        ReadFailed,
    }

    private async Task<Outcome> BackfillAsync(PhotoProcessor processor, Candidate candidate, CancellationToken cancellationToken)
    {
        byte[]? content;
        try
        {
            content = await ReadAsync(candidate.Source, cancellationToken);
        }
        catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            // The storage failed (network, bucket): not the photo's fault, try again in the next pass.
            LogReadFailed(e.GetType().Name);
            return Outcome.ReadFailed;
        }

        var use = candidate.Kind switch
        {
            Kind.Avatar or Kind.DogPhoto => PhotoUse.Avatar,
            Kind.Cover => PhotoUse.Cover,
            _ => PhotoUse.Gallery,
        };
        var derived = content is null ? null : await processor.DeriveAsync(content, use, cancellationToken);
        if (derived?.Variant is not { } variant)
        {
            // Missing or undecodable: the source's own name stands for the variant, so that the photo is not tried again.
            return await WriteAsync(candidate, candidate.Source, derived?.Placeholder, cancellationToken) ? Outcome.Unrecoverable : Outcome.Skipped;
        }

        var variantFileName = await PhotoEndpoints.StoreAsync(storage, variant, PhotoVariants.Format, cancellationToken);
        bool written;
        try
        {
            written = await WriteAsync(candidate, variantFileName, derived.Placeholder, cancellationToken);
        }
        catch
        {
            await storage.DeleteAsync(variantFileName, CancellationToken.None);
            throw;
        }

        if (!written)
        {
            await storage.DeleteAsync(variantFileName, cancellationToken);
            return Outcome.Skipped;
        }

        return Outcome.Produced;
    }

    /// <summary>The bytes of a stored file, or null when it does not exist.</summary>
    private async Task<byte[]?> ReadAsync(string fileName, CancellationToken cancellationToken)
    {
        if (!PhotoFileNames.IsValid(fileName))
        {
            return null;
        }

        await using var content = await storage.OpenReadAsync(fileName, cancellationToken);
        if (content is null)
        {
            return null;
        }

        using var buffer = new MemoryStream(content.Length is { } length and <= int.MaxValue ? (int)length : 0);
        await content.Stream.CopyToAsync(buffer, cancellationToken);
        return buffer.ToArray();
    }

    /// <summary>
    /// Writes the variant and the placeholder only if the row still names <see cref="Candidate.Original"/> and still has no
    /// variant; false when it changed meanwhile (nothing written).
    /// </summary>
    private async Task<bool> WriteAsync(Candidate candidate, string variant, string? placeholder, CancellationToken cancellationToken)
    {
        var (id, original) = (candidate.Id, candidate.Original);
        var updated = candidate.Kind switch
        {
            Kind.Avatar => await db.Users
                .Where(u => u.Id == id && u.PhotoFileName == original && u.PhotoThumbnailFileName == null)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.PhotoThumbnailFileName, variant).SetProperty(u => u.PhotoPlaceholder, placeholder), cancellationToken),
            Kind.Cover => await db.Users
                .Where(u => u.Id == id && u.CoverPhotoFileName == original && u.CoverThumbnailFileName == null)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.CoverThumbnailFileName, variant).SetProperty(u => u.CoverPlaceholder, placeholder), cancellationToken),
            Kind.DogPhoto => await db.Dogs
                .Where(d => d.Id == id && d.PhotoFileName == original && d.PhotoThumbnailFileName == null)
                .ExecuteUpdateAsync(s => s.SetProperty(d => d.PhotoThumbnailFileName, variant).SetProperty(d => d.PhotoPlaceholder, placeholder), cancellationToken),
            _ => await db.Photos
                .Where(p => p.Id == id && p.FileName == original && p.SmallThumbnailFileName == null && p.RemovedAt == null && p.PurgedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.SmallThumbnailFileName, variant).SetProperty(p => p.Placeholder, placeholder), cancellationToken),
        };
        return updated == 1;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Photo variant backfill: {Produced} produced, {Unrecoverable} without a usable original, {Skipped} left for later")]
    private partial void LogRun(int produced, int unrecoverable, int skipped);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Photo variant backfill could not read a photo ({Error}); it is tried again later")]
    private partial void LogReadFailed(string error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Photo variant backfill stops: {Failed} photos could not be read in two passes in a row; they are tried again after the next start")]
    private partial void LogGaveUp(int failed);
}
