using System.Diagnostics;
using System.Linq.Expressions;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// Generates, describes and removes the demo data set (ADR 0027). Demo accounts are ordinary
/// <c>Dev</c> accounts whose subject starts with <see cref="DemoDataBuilder.SubjectPrefix"/>;
/// nothing that belongs to another account is ever deleted or changed, apart from what removing
/// any account implies (their blocks of a demo account, their registrations' place in a demo walk).
/// </summary>
public sealed partial class DemoDataService(
    UzuDbContext db,
    IPhotoStorage storage,
    DemoPhotoFetcher photoFetcher,
    HomeAreaGrid homeAreaGrid,
    AccountStatusCache accountStatus,
    IOptions<PhotoProcessingOptions> photoOptions,
    TimeProvider timeProvider,
    ILogger<DemoDataService> logger)
{
    /// <summary>Transaction-level advisory lock key: two generations or removals never interleave.</summary>
    private const int ParallelDeletions = 8;

    private const long LockKey = 0x646f676f_64656d6f; // "dogodemo"

    /// <summary>Demo accounts deleted by <see cref="RemoveAllAsync"/>, to forget in the account status cache once committed.</summary>
    private readonly List<Guid> _removedAccounts = [];

    private static readonly Expression<Func<User, bool>> IsDemoUser = u =>
        u.Provider == IdentityProvider.Dev && u.ProviderSubject.StartsWith(DemoDataBuilder.SubjectPrefix);

    /// <summary>Removes the previous demo data, then creates the data set again, in one transaction.</summary>
    public async Task<DemoDataGenerationResponse> GenerateAsync(bool withPhotos, CancellationToken cancellationToken)
    {
        var stopwatch = Stopwatch.StartNew();
        var set = DemoDataBuilder.Build(timeProvider.GetUtcNow(), homeAreaGrid);

        // Pictures first, outside the transaction: downloads may take a while. Every file created is listed, to delete it if the
        // generation fails.
        var created = new List<string>();
        DemoPhotoResult photos;
        try
        {
            photos = await ProducePicturesAsync(set, withPhotos, created, cancellationToken);
        }
        catch
        {
            await DeleteFilesAsync(created);
            throw;
        }

        IReadOnlyList<string> previousFiles;
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await LockAsync(cancellationToken);
            previousFiles = await RemoveAllAsync(cancellationToken);

            db.AddRange(set.Users);
            db.AddRange(set.Dogs);
            db.AddRange(set.DogMembers);
            db.AddRange(set.Organizations);
            db.AddRange(set.Memberships);
            db.AddRange(set.Series);
            db.AddRange(set.Walks);
            db.AddRange(set.Registrations);
            db.AddRange(set.Conversations);
            db.AddRange(set.Messages);
            db.AddRange(set.Blocks);
            db.AddRange(set.Reports);
            db.AddRange(set.CarerProfiles);
            db.AddRange(set.Friendships);
            db.AddRange(set.PhotoRows);
            db.AddRange(set.Souvenirs);
            db.AddRange(set.SouvenirDogs);
            db.AddRange(set.Reactions);
            db.AddRange(set.Comments);
            db.AddRange(set.CareRequests);
            db.AddRange(set.CareRequestDogs);
            db.AddRange(set.CareApplications);
            db.AddRange(set.Cares);
            db.AddRange(set.CareReviews);
            db.AddRange(set.ConversationMembers);
            await db.SaveChangesAsync(cancellationToken);

            // Inserts are stamped with the current time; a second save back-dates them.
            foreach (var (entity, createdAt) in set.CreatedAt)
            {
                entity.CreatedAt = createdAt;
            }

            await db.SaveChangesAsync(cancellationToken);
            cancellationToken.ThrowIfCancellationRequested();

            // Not cancellable: cut short, it could not be told whether the new set is in, and its files would be erased.
            await transaction.CommitAsync(CancellationToken.None);
        }
        catch
        {
            await DeleteFilesAsync(created);
            throw;
        }
        finally
        {
            db.ChangeTracker.Clear();
        }

        await accountStatus.InvalidateAsync(_removedAccounts, CancellationToken.None);
        await DeleteFilesAsync(previousFiles);
        var counts = await CountAsync(cancellationToken);
        LogGenerated(counts.Owners + counts.Educators, counts.Walks, photos.Stored, photos.Failed, stopwatch.ElapsedMilliseconds);
        return new DemoDataGenerationResponse(counts, withPhotos, photos.Stored, photos.Failed);
    }

    /// <summary>
    /// Produces every picture of the set. Those that have a source are fetched (when photos are requested) while the others are
    /// drawn; then whatever could not be fetched is drawn too. A source that fails is never an error, so nobody is left without
    /// a picture.
    /// </summary>
    private async Task<DemoPhotoResult> ProducePicturesAsync(DemoDataSet set, bool withPhotos, List<string> created, CancellationToken cancellationToken)
    {
        var options = photoOptions.Value;
        var sourced = withPhotos ? set.Pictures.Where(photoFetcher.HasSource).ToList() : [];
        var fetching = withPhotos ? photoFetcher.FetchAsync(sourced, cancellationToken) : Task.FromResult(new DemoPhotoResult([], 0, 0));
        var drawing = DemoImages.ProduceAsync([.. set.Pictures.Except(sourced)], storage, options, cancellationToken);
        try
        {
            await Task.WhenAll(fetching, drawing);
        }
        catch
        {
            // Both are over; each one erased its own files when it failed, the other one's are ours to erase.
            created.AddRange(fetching.IsCompletedSuccessfully ? fetching.Result.StoredFiles : []);
            created.AddRange(drawing.IsCompletedSuccessfully ? drawing.Result : []);
            throw;
        }

        var fetched = fetching.Result;
        created.AddRange(fetched.StoredFiles);
        created.AddRange(drawing.Result);
        created.AddRange(await DemoImages.ProduceAsync([.. sourced.Where(p => !p.IsStored)], storage, options, cancellationToken));
        return fetched;
    }

    /// <summary>Removes every demo account and what belongs to it, photo files included.</summary>
    public async Task RemoveAsync(CancellationToken cancellationToken)
    {
        IReadOnlyList<string> files;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            await LockAsync(cancellationToken);
            files = await RemoveAllAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await accountStatus.InvalidateAsync(_removedAccounts, CancellationToken.None);
        await DeleteFilesAsync(files);
        LogRemoved(files.Count);
    }

    public async Task<DemoDataStatusResponse> GetStatusAsync(CancellationToken cancellationToken)
    {
        var counts = await CountAsync(cancellationToken);
        var users = await db.Users.AsNoTracking().Where(IsDemoUser)
            .OrderBy(u => u.DisplayName)
            .Select(u => new
            {
                u.Id,
                u.ProviderSubject,
                u.DisplayName,
                u.PhotoFileName,
                u.PhotoThumbnailFileName,
                u.PhotoPlaceholder,
                Dogs = u.DogLinks.Where(m => m.Role == DogMemberRole.Owner).OrderBy(m => m.Dog.CreatedAt).ThenBy(m => m.Dog.Name).Select(m => m.Dog.Name).ToList(),
                Organization = db.Memberships
                    .Where(m => m.UserId == u.Id && m.Status == MembershipStatus.Accepted
                        && (m.Role == MembershipRole.Owner || m.Role == MembershipRole.Educator))
                    .OrderBy(m => m.Role).ThenBy(m => m.Organization.Name)
                    .Select(m => m.Organization.Name)
                    .FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var accounts = users.Select(u => new DemoAccountResponse(
                u.ProviderSubject,
                u.DisplayName,
                PhotoUrls.For(u.PhotoFileName),
                u.Organization is null ? DemoAccountKind.Owner : DemoAccountKind.Educator,
                u.Dogs,
                u.Organization,
                DemoShowcaseAccounts.TagOf(u.ProviderSubject),
                PhotoUrls.For(u.PhotoThumbnailFileName),
                u.PhotoPlaceholder))
            // Stable sort: the showcase accounts first, in their order, then every other account as the query sorted them.
            .OrderBy(a => DemoShowcaseAccounts.RankOf(a.Subject))
            .ToList();
        return new DemoDataStatusResponse(accounts.Count > 0, counts, accounts);
    }

    private async Task<DemoDataCounts> CountAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var demoUsers = db.Users.AsNoTracking().Where(IsDemoUser);
        var demoIds = demoUsers.Select(u => u.Id);
        var educators = await demoUsers.CountAsync(
            u => db.Memberships.Any(m => m.UserId == u.Id && m.Status == MembershipStatus.Accepted
                && (m.Role == MembershipRole.Owner || m.Role == MembershipRole.Educator)),
            cancellationToken);
        var walks = db.Walks.Where(w => w.OrganizerId != null && demoIds.Contains(w.OrganizerId.Value));
        var dogs = db.Dogs.Where(d => d.Members.Any(m => demoIds.Contains(m.UserId)));
        return new DemoDataCounts(
            Owners: await demoUsers.CountAsync(cancellationToken) - educators,
            Educators: educators,
            Dogs: await dogs.CountAsync(cancellationToken),
            Organizations: await db.Organizations.CountAsync(o => o.CreatedById != null && demoIds.Contains(o.CreatedById.Value), cancellationToken),
            Walks: await walks.CountAsync(cancellationToken),
            UpcomingWalks: await walks.CountAsync(w => w.StartsAt > now, cancellationToken),
            PastWalks: await walks.CountAsync(w => w.StartsAt <= now, cancellationToken),
            Registrations: await db.Registrations.CountAsync(r => demoIds.Contains(r.UserId), cancellationToken),
            Messages: await db.Messages.CountAsync(m => m.AuthorId != null && demoIds.Contains(m.AuthorId.Value), cancellationToken),
            Blocks: await db.Blocks.CountAsync(b => demoIds.Contains(b.BlockerId), cancellationToken),
            Reports: await db.Reports.CountAsync(r => r.ReporterId != null && demoIds.Contains(r.ReporterId.Value), cancellationToken),
            Photos: await demoUsers.CountAsync(u => u.PhotoFileName != null, cancellationToken)
                + await dogs.CountAsync(d => d.PhotoFileName != null, cancellationToken));
    }

    /// <summary>
    /// Deletes the demo accounts and what belongs to them, inside the caller's transaction, and
    /// returns their photo files to delete after the commit. What other accounts wrote stays:
    /// a demo walk with another person's registration or message is kept like the walks of a deleted
    /// account (spec §4.8: cancelled if upcoming, without organizer), and so is a demo organisation
    /// with another member or another person's walk.
    /// </summary>
    private async Task<IReadOnlyList<string>> RemoveAllAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var demoIds = await db.Users.Where(IsDemoUser).Select(u => u.Id).ToListAsync(cancellationToken);
        if (demoIds.Count == 0)
        {
            return [];
        }

        _removedAccounts.AddRange(demoIds);

        // Dogs whose humans are all demo accounts; a dog someone else also owns stays with them (see below).
        var demoDogs = db.Dogs.Where(d => d.Members.Any(m => demoIds.Contains(m.UserId)) && !d.Members.Any(m => !demoIds.Contains(m.UserId)));
        // The accounts, then every dog linked to them, then (below) the photos are locked (FOR UPDATE, by id) before their file
        // names are read: the variant backfill writes a variant with a conditional update of the row, which either commits
        // before the lock (its variant is read and erased) or waits and then finds the row gone (it erases its own file).
        var lockedUserIds = demoIds.Order().ToArray();
        await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM users WHERE id = ANY({lockedUserIds}) ORDER BY id FOR UPDATE")
            .ToListAsync(cancellationToken);
        var linkedDogIds = await db.Dogs.Where(d => d.Members.Any(m => demoIds.Contains(m.UserId)))
            .OrderBy(d => d.Id)
            .Select(d => d.Id)
            .ToArrayAsync(cancellationToken);
        await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM dogs WHERE id = ANY({linkedDogIds}) ORDER BY id FOR UPDATE")
            .ToListAsync(cancellationToken);

        // Avatars, covers and dog photos, with their variants.
        var files = (await db.Users.Where(u => demoIds.Contains(u.Id))
                .Select(u => new[] { u.PhotoFileName, u.PhotoThumbnailFileName, u.CoverPhotoFileName, u.CoverThumbnailFileName })
                .ToListAsync(cancellationToken))
            .Concat(await demoDogs.Select(d => new[] { d.PhotoFileName, d.PhotoThumbnailFileName }).ToListAsync(cancellationToken))
            .SelectMany(names => names)
            .OfType<string>()
            .ToList();

        // Photo drafts someone uploaded while signed in as a demo account, files included (like an account deletion).
        var demoDrafts = db.Photos.Drafts().Where(p => p.UploaderId != null && demoIds.Contains(p.UploaderId.Value));
        files.AddRange(await demoDrafts.LockFileNamesAsync(db, cancellationToken));
        await demoDrafts.ExecuteDeleteAsync(cancellationToken);

        // Walks: kept when someone else registered or wrote; deleted otherwise (with their registrations and thread).
        var demoWalks = db.Walks.Where(w => w.OrganizerId != null && demoIds.Contains(w.OrganizerId.Value));
        var keptWalkIds = await demoWalks
            .Where(w => db.Registrations.Any(r => r.WalkId == w.Id && !demoIds.Contains(r.UserId))
                || db.Messages.Any(m => m.ConversationId == w.Id && m.AuthorId != null && !demoIds.Contains(m.AuthorId.Value)))
            .Select(w => w.Id)
            .ToListAsync(cancellationToken);
        await db.Walks.Where(w => keptWalkIds.Contains(w.Id) && w.Status == WalkStatus.Scheduled && w.StartsAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(w => w.Status, WalkStatus.Cancelled), cancellationToken);
        await db.Walks.Where(w => keptWalkIds.Contains(w.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(w => w.OrganizerId, (Guid?)null), cancellationToken);
        await demoWalks.ExecuteDeleteAsync(cancellationToken);

        // What the demo accounts wrote or registered anywhere else.
        await db.Messages.Where(m => m.AuthorId != null && demoIds.Contains(m.AuthorId.Value)).ExecuteDeleteAsync(cancellationToken);
        await db.Registrations.Where(r => demoIds.Contains(r.UserId)).ExecuteDeleteAsync(cancellationToken);
        await db.Reports.Where(r => r.ReporterId != null && demoIds.Contains(r.ReporterId.Value)).ExecuteDeleteAsync(cancellationToken);

        // V2 (spec §4.16). Photos of their souvenirs: the rows go with the souvenirs (cascade), the files after the commit.
        files.AddRange(await db.Photos
            .Where(p => p.SouvenirId != null && demoIds.Contains(p.Souvenir!.AuthorId))
            .LockFileNamesAsync(db, cancellationToken));
        await RemoveCareAsync(demoIds, now, cancellationToken);

        // What the demo accounts wrote on other people's content stays attached to nothing otherwise (foreign keys set it to null):
        // their comments and the reviews they wrote.
        await db.Comments.Where(c => c.AuthorId != null && demoIds.Contains(c.AuthorId.Value)).ExecuteDeleteAsync(cancellationToken);
        await db.CareReviews.Where(r => r.AuthorId != null && demoIds.Contains(r.AuthorId.Value)).ExecuteDeleteAsync(cancellationToken);

        // Organisations: kept (without creator, closed if no owner is left) when someone else is a
        // member or carries a walk there; deleted otherwise, with their memberships.
        var demoOrganizations = db.Organizations.Where(o => o.CreatedById != null && demoIds.Contains(o.CreatedById.Value));
        var keptOrganizationIds = await demoOrganizations
            .Where(o => o.Memberships.Any(m => !demoIds.Contains(m.UserId)) || db.Walks.Any(w => w.OrganizationId == o.Id))
            .Select(o => o.Id)
            .ToListAsync(cancellationToken);


        // Photos of the pages: of the organisations deleted below (the cascade alone leaves their files behind), and those a demo
        // account added to another organisation's page.
        var organizationPhotos = db.Photos.Where(p => p.OrganizationId != null
            && ((p.Organization!.CreatedById != null && demoIds.Contains(p.Organization.CreatedById.Value) && !keptOrganizationIds.Contains(p.OrganizationId.Value))
                || (p.UploaderId != null && demoIds.Contains(p.UploaderId.Value))));
        files.AddRange(await organizationPhotos.LockFileNamesAsync(db, cancellationToken));
        await organizationPhotos.ExecuteDeleteAsync(cancellationToken);

        await db.Memberships.Where(m => demoIds.Contains(m.UserId)).ExecuteDeleteAsync(cancellationToken);
        await db.Organizations.Where(o => keptOrganizationIds.Contains(o.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.CreatedById, (Guid?)null), cancellationToken);
        await db.Organizations
            .Where(o => keptOrganizationIds.Contains(o.Id)
                && !o.Memberships.Any(m => m.Role == MembershipRole.Owner && m.Status == MembershipStatus.Accepted))
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Closed), cancellationToken);
        await demoOrganizations.Where(o => !keptOrganizationIds.Contains(o.Id)).ExecuteDeleteAsync(cancellationToken);

        // A dog someone else is also linked to stays, as after an account deletion (V2 spec §4.9): a demo primary owner hands the
        // role to the oldest co-owner left; a dog left with carers only has no owner any more and is deleted, its photo with it.
        var keptDogs = await db.Dogs.AsNoTracking()
            .Where(d => d.Members.Any(m => demoIds.Contains(m.UserId)) && d.Members.Any(m => !demoIds.Contains(m.UserId)))
            .Include(d => d.Members)
            .ToListAsync(cancellationToken);
        var keptDogIds = keptDogs.Select(d => d.Id).ToList();
        await db.DogMembers.Where(m => keptDogIds.Contains(m.DogId) && demoIds.Contains(m.UserId)).ExecuteDeleteAsync(cancellationToken);
        var ownerless = new List<Guid>();
        foreach (var dog in keptDogs)
        {
            var hadDemoPrimary = dog.Members.Any(m => m.IsPrimary && demoIds.Contains(m.UserId));
            dog.Members.RemoveAll(m => demoIds.Contains(m.UserId));
            if (!dog.Members.Any(m => m.Role == DogMemberRole.Owner))
            {
                ownerless.Add(dog.Id);
                files.AddRange(dog.PhotoFileNames());
            }
            else if (hadDemoPrimary && DogEndpoints.OldestCoOwner(dog, Guid.Empty) is { } successor)
            {
                await DogEndpoints.SetPrimaryAsync(db, dog.Id, successor.UserId, cancellationToken);
            }
        }

        await DogEndpoints.DeleteLockedDogsAsync(db, ownerless, null, now, cancellationToken);

        // Their dogs (with their links and invitations), then the accounts; their remaining links,
        // series, blocks (both ways), devices, preferences and sessions follow by cascade.
        await demoDogs.ExecuteDeleteAsync(cancellationToken);
        await db.Users.Where(u => demoIds.Contains(u.Id)).ExecuteDeleteAsync(cancellationToken);
        return files;
    }

    /// <summary>
    /// Care requests and conversations of the demo accounts. A request they created is deleted with its applications, cares and
    /// reviews, unless another account is a party to it (an application, a care): it then stays like the request of a deleted
    /// account, cancelled if it was still going on (spec §4.16). Upcoming cares they were to give are cancelled. Private and care
    /// conversations that only demo accounts belong to are deleted with their messages.
    /// </summary>
    private async Task RemoveCareAsync(List<Guid> demoIds, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var demoRequests = db.CareRequests.Where(r => r.CreatedById != null && demoIds.Contains(r.CreatedById.Value));
        var keptRequestIds = await demoRequests
            .Where(r => r.Applications.Any(a => !demoIds.Contains(a.CarerId))
                || r.Cares.Any(c => c.CarerId != null && !demoIds.Contains(c.CarerId.Value)))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        await db.Cares.Where(c => keptRequestIds.Contains(c.CareRequestId) && c.Status == CareStatus.Scheduled && c.EndsAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, CareStatus.Cancelled), cancellationToken);
        await db.CareApplications.Where(a => keptRequestIds.Contains(a.CareRequestId) && a.Status == CareApplicationStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, CareApplicationStatus.Declined), cancellationToken);
        await db.CareRequests
            .Where(r => keptRequestIds.Contains(r.Id) && (r.Status == CareRequestStatus.Open || r.Status == CareRequestStatus.Confirmed))
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, CareRequestStatus.Cancelled), cancellationToken);
        await db.Cares
            .Where(c => c.CarerId != null && demoIds.Contains(c.CarerId.Value) && c.Status == CareStatus.Scheduled && c.EndsAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, CareStatus.Cancelled), cancellationToken);
        await demoRequests.Where(r => !keptRequestIds.Contains(r.Id)).ExecuteDeleteAsync(cancellationToken);

        await db.Conversations
            .Where(c => c.Kind != ConversationKind.Walk
                && c.Members.Any(m => demoIds.Contains(m.UserId))
                && !c.Members.Any(m => !demoIds.Contains(m.UserId)))
            .ExecuteDeleteAsync(cancellationToken);
    }

    private Task LockAsync(CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey})", cancellationToken);

    /// <summary>Deletes files, several at a time: a remote storage answers one request at a time slowly, and a set holds hundreds of files.</summary>
    private async Task DeleteFilesAsync(IEnumerable<string> files) =>
        await Parallel.ForEachAsync(
            files,
            new ParallelOptions { MaxDegreeOfParallelism = ParallelDeletions },
            async (file, _) => await storage.DeleteAsync(file, CancellationToken.None));

    [LoggerMessage(Level = LogLevel.Information, Message = "Demo data generated: {AccountCount} accounts, {WalkCount} walks, {PhotoCount} photos fetched, {FailedCount} drawn instead, in {ElapsedMilliseconds} ms")]
    private partial void LogGenerated(int accountCount, int walkCount, int photoCount, int failedCount, long elapsedMilliseconds);

    [LoggerMessage(Level = LogLevel.Information, Message = "Demo data removed ({FileCount} photo files)")]
    private partial void LogRemoved(int fileCount);
}
