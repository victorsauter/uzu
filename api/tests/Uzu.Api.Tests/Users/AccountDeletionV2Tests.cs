using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Tests.DemoData;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Users;

/// <summary>
/// The table of V2 spec §4.16 for an account deletion, row by row, on the demo set: it holds a person of each kind (a carer without a
/// dog, a primary owner whose dogs have carers, a co-owner, an owner of a page, someone who wrote and received reviews), with
/// their covers, friendships, souvenirs and photo files, care and conversations. Nothing of the deleted person may remain, and what
/// the table says is kept stays, without them.
/// </summary>
public sealed class AccountDeletionV2Tests(ApiFixture fixture) : DemoDataTestBase(fixture)
{
    private Task<Guid> IdOfAsync(string key) =>
        WithDbAsync(db => db.Users.Where(u => u.ProviderSubject == "demo-" + key).Select(u => u.Id).SingleAsync(Ct));

    private async Task DeleteAsync(string key)
    {
        var client = await SignInAsDemoAsync("demo-" + key);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
    }

    private bool Exists(string fileName) => File.Exists(Path.Combine(Factory.PhotoPath, fileName));

    /// <summary>
    /// The columns of every table that reference <c>users</c> (foreign keys): after a deletion, none of them holds the person any more.
    /// </summary>
    private async Task<List<(string Table, string Column)>> UserColumnsAsync() => await WithDbAsync(async db =>
    {
        var rows = new List<(string, string)>();
        var connection = db.Database.GetDbConnection();
        await connection.OpenAsync(Ct);
        try
        {
            await using var command = connection.CreateCommand();
            command.CommandText = """
                SELECT c.conrelid::regclass::text, a.attname
                FROM pg_constraint c
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
                WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
                """;
            await using var reader = await command.ExecuteReaderAsync(Ct);
            while (await reader.ReadAsync(Ct))
            {
                rows.Add((reader.GetString(0), reader.GetString(1)));
            }
        }
        finally
        {
            await connection.CloseAsync();
        }

        return rows;
    });

    private async Task AssertNoReferenceToAsync(Guid userId)
    {
        var columns = await UserColumnsAsync();
        Assert.True(columns.Count > 20); // The scan itself works: the schema has many references to users.
        await WithDbAsync(async db =>
        {
            var connection = db.Database.GetDbConnection();
            await connection.OpenAsync(Ct);
            try
            {
                foreach (var (table, column) in columns)
                {
                    await using var command = connection.CreateCommand();
                    command.CommandText = $"SELECT count(*) FROM {table} WHERE {column} = @id"; // Names come from the catalog, not from a request.
                    var parameter = command.CreateParameter();
                    parameter.ParameterName = "id";
                    parameter.Value = userId;
                    command.Parameters.Add(parameter);
                    var count = Convert.ToInt32(await command.ExecuteScalarAsync(Ct), System.Globalization.CultureInfo.InvariantCulture);
                    Assert.True(count == 0, $"{table}.{column} still references the deleted account ({count} rows).");
                }
            }
            finally
            {
                await connection.CloseAsync();
            }
        });
    }

    [Fact]
    public async Task Nothing_personal_remains()
    {
        await GenerateAsync();

        // Camille Aubry: a carer without a dog, with a cover, an area, interests, a souvenir with photos, paws and a comment,
        // friendships, requests, a regular carer of Filou, applications (one accepted, with a care to come) and conversations.
        var camilleId = await IdOfAsync("camille-aubry");
        var filouId = await WithDbAsync(db => db.Dogs.Where(d => d.Name == "Filou").Select(d => d.Id).SingleAsync(Ct));
        var (cover, souvenirFiles, souvenirIds, pawCount, comment, pendingApplication, upcomingCare, acceptedApplication) = await WithDbAsync(async db => (
            await db.Users.Where(u => u.Id == camilleId).Select(u => u.CoverPhotoFileName).SingleAsync(Ct),
            (await db.Photos.Where(p => p.Souvenir!.AuthorId == camilleId).Select(p => new { p.FileName, p.ThumbnailFileName, p.SmallThumbnailFileName }).ToListAsync(Ct))
                .SelectMany(p => new[] { p.FileName, p.ThumbnailFileName, p.SmallThumbnailFileName! }).ToList(),
            await db.Souvenirs.Where(s => s.AuthorId == camilleId).Select(s => s.Id).ToListAsync(Ct),
            await db.SouvenirReactions.CountAsync(r => r.UserId == camilleId, Ct),
            await db.Comments.SingleAsync(c => c.AuthorId == camilleId, Ct),
            await db.CareApplications.SingleAsync(a => a.CarerId == camilleId && a.Status == CareApplicationStatus.Pending, Ct),
            await db.Cares.SingleAsync(c => c.CarerId == camilleId && c.Status == CareStatus.Scheduled, Ct),
            await db.CareApplications.SingleAsync(a => a.CarerId == camilleId && a.Status == CareApplicationStatus.Accepted, Ct)));
        Assert.NotNull(cover);
        Assert.True(Exists(cover));
        var coverVariant = await WithDbAsync(db => db.Users.Where(u => u.Id == camilleId).Select(u => u.CoverThumbnailFileName).SingleAsync(Ct));
        Assert.True(Exists(coverVariant!));
        Assert.NotEmpty(souvenirFiles);
        Assert.All(souvenirFiles, f => Assert.True(Exists(f)));
        Assert.True(pawCount > 0);
        var julieId = await IdOfAsync("julie-bernard");
        var directConversation = await WithDbAsync(db => db.Conversations.SingleAsync(c => c.Kind == ConversationKind.Direct && c.DirectKey == Friendship.PairKeyOf(camilleId, julieId), Ct));
        var camilleMessages = await WithDbAsync(db => db.Messages.Where(m => m.AuthorId == camilleId).Select(m => m.Id).ToListAsync(Ct));
        Assert.NotEmpty(camilleMessages);
        var feedBefore = await WithDbAsync(db => db.Souvenirs.CountAsync(Ct));
        var totalPhotos = await WithDbAsync(db => db.Photos.CountAsync(Ct));
        Assert.True(await WithDbAsync(db => db.Friendships.AnyAsync(f => f.RequesterId == camilleId || f.AddresseeId == camilleId, Ct)));
        Assert.True(await WithDbAsync(db => db.Friendships.AnyAsync(f => f.Status == FriendshipStatus.Pending && (f.RequesterId == camilleId || f.AddresseeId == camilleId), Ct)));
        Assert.True(await WithDbAsync(db => db.CarerProfiles.AnyAsync(p => p.UserId == camilleId, Ct)));

        await DeleteAsync("camille-aubry");

        await AssertNoReferenceToAsync(camilleId);
        Assert.False(Exists(cover));
        Assert.False(Exists(coverVariant!));
        Assert.All(souvenirFiles, f => Assert.False(Exists(f)));
        await WithDbAsync(async db =>
        {
            // Area, interests, last activity and the carer profile went with the row; the souvenirs went with their photos.
            Assert.False(await db.Users.AnyAsync(u => u.Id == camilleId, Ct));
            Assert.False(await db.CarerProfiles.AnyAsync(p => p.UserId == camilleId, Ct));
            Assert.Equal(feedBefore - souvenirIds.Count, await db.Souvenirs.CountAsync(Ct));
            Assert.Equal(totalPhotos - souvenirFiles.Count / 3, await db.Photos.CountAsync(Ct));
            Assert.Equal(0, await db.SouvenirDogs.CountAsync(d => souvenirIds.Contains(d.SouvenirId), Ct));
            Assert.Equal(0, await db.Friendships.CountAsync(f => f.PairKey.Contains(camilleId.ToString("N")), Ct));

            // Her link to Filou (a regular carer) is gone, the dog stays with its owner; her paws are deleted.
            Assert.Equal(0, await db.DogMembers.CountAsync(m => m.UserId == camilleId, Ct));
            Assert.True(await db.DogMembers.AnyAsync(m => m.DogId == filouId && m.IsPrimary, Ct));

            // Her comment on another souvenir stays, without author.
            var kept = await db.Comments.SingleAsync(c => c.Id == comment.Id, Ct);
            Assert.Equal((comment.Text, null), (kept.Text, kept.AuthorId));

            // Her applications are deleted; the care she was to give is cancelled and has no carer; the conversations of her applications stay,
            // with their messages, without application (and without her).
            Assert.False(await db.CareApplications.AnyAsync(a => a.Id == pendingApplication.Id || a.Id == acceptedApplication.Id, Ct));
            var care = await db.Cares.SingleAsync(c => c.Id == upcomingCare.Id, Ct);
            Assert.Equal((CareStatus.Cancelled, null), (care.Status, care.CarerId));
            var careConversations = await db.Conversations.Where(c => c.Kind == ConversationKind.Care).ToListAsync(Ct);
            Assert.DoesNotContain(careConversations, c => c.CareApplicationId == pendingApplication.Id || c.CareApplicationId == acceptedApplication.Id);
            Assert.Equal(careConversations.Count, await db.Conversations.CountAsync(c => c.Kind == ConversationKind.Care, Ct));

            // The direct conversation stays for Julie, with its messages, without author for Camille's.
            Assert.Equal(directConversation.Id, (await db.Conversations.SingleAsync(c => c.Id == directConversation.Id, Ct)).Id);
            Assert.Equal([julieId], await db.ConversationMembers.Where(m => m.ConversationId == directConversation.Id).Select(m => m.UserId).ToListAsync(Ct));
            Assert.All(await db.Messages.Where(m => camilleMessages.Contains(m.Id)).ToListAsync(Ct), m => Assert.Null(m.AuthorId));
            Assert.Equal(camilleMessages.Count, await db.Messages.CountAsync(m => camilleMessages.Contains(m.Id), Ct));
        });

        // Julie still reads it, but sending is closed (spec §4.13).
        var julie = await SignInAsDemoAsync("demo-julie-bernard");
        var conversation = await julie.GetFromJsonAsync<JsonElement>($"/api/v1/conversations/{directConversation.Id}", Json, Ct);
        Assert.False(conversation.GetProperty("canSend").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await julie.PostAsJsonAsync($"/api/v1/conversations/{directConversation.Id}/messages", new { text = "Coucou" }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await julie.GetAsync($"/api/v1/users/{camilleId}", Ct)).StatusCode);
    }

    [Fact]
    public async Task A_primary_owner_hands_the_dog_over_or_deletes_it_with_its_carers_and_a_care_request_is_kept_without_creator()
    {
        await GenerateAsync();
        var monique = await IdOfAsync("monique-biehler");
        var louis = await IdOfAsync("louis-fournier");
        var odile = await IdOfAsync("odile-bilger");
        var marie = await IdOfAsync("marie-schmitt");
        var (kiki, pepere, filou) = await WithDbAsync(async db => (
            await db.Dogs.SingleAsync(d => d.Name == "Kiki", Ct),
            await db.Dogs.SingleAsync(d => d.Name == "Pépère", Ct),
            await db.Dogs.SingleAsync(d => d.Name == "Filou", Ct)));
        var requestIds = await WithDbAsync(db => db.CareRequests
            .Where(r => r.Note.StartsWith("Trois nuits chez ma sœur") || r.Note.StartsWith("Quelques jours chez mes cousins"))
            .Select(r => r.Id)
            .ToListAsync(Ct));
        Assert.Equal(2, requestIds.Count);

        await DeleteAsync("monique-biehler");
        await DeleteAsync("odile-bilger");
        await DeleteAsync("marie-schmitt");

        await AssertNoReferenceToAsync(monique);
        await AssertNoReferenceToAsync(odile);
        await AssertNoReferenceToAsync(marie);
        await WithDbAsync(async db =>
        {
            // Kiki goes to its co-owner, who becomes its primary owner.
            var link = await db.DogMembers.SingleAsync(m => m.DogId == kiki.Id, Ct);
            Assert.Equal((louis, DogMemberRole.Owner, true), (link.UserId, link.Role, link.IsPrimary));

            // Pépère and Filou had no co-owner: deleted, with their regular carer's link (Pierre Obrecht and Camille Aubry).
            Assert.False(await db.Dogs.AnyAsync(d => d.Id == pepere.Id || d.Id == filou.Id, Ct));
            Assert.False(await db.DogMembers.AnyAsync(m => m.DogId == pepere.Id || m.DogId == filou.Id, Ct));
            Assert.Equal(0, await db.CareRequestDogs.CountAsync(d => d.DogId == pepere.Id || d.DogId == filou.Id, Ct));

            // Marie's confirmed request: cancelled with its care, kept without creator; Odile's too. Neither keeps the creator's
            // free text nor their commune and cell.
            var requests = await db.CareRequests.AsNoTracking().Where(r => requestIds.Contains(r.Id)).ToListAsync(Ct);
            Assert.Equal(2, requests.Count);
            Assert.All(requests, r => Assert.Equal((CareRequestStatus.Cancelled, null), (r.Status, r.CreatedById)));
            Assert.All(requests, r => Assert.Equal(("", null, null), (r.Note, r.Area, r.AreaLabel)));
            Assert.Equal(0, await db.CareRequests.CountAsync(r => r.CreatedById == null && (r.Note != "" || r.AreaLabel != null || r.Area != null), Ct));
            Assert.All(await db.Cares.Where(c => requests.Select(r => r.Id).Contains(c.CareRequestId)).ToListAsync(Ct), c => Assert.Equal(CareStatus.Cancelled, c.Status));
        });
    }

    [Fact]
    public async Task Reviews_written_stay_without_author_and_reviews_received_go_with_the_person()
    {
        await GenerateAsync();
        var leonie = await IdOfAsync("leonie-muller");
        var melanie = await IdOfAsync("melanie-roth");
        var request = await WithDbAsync(db => db.CareRequests.SingleAsync(r => r.Note.StartsWith("Une semaine d'examens"), Ct));
        Assert.Equal(2, await WithDbAsync(db => db.CareReviews.CountAsync(r => r.CareRequestId == request.Id, Ct)));

        await DeleteAsync("leonie-muller");

        await AssertNoReferenceToAsync(leonie);
        await WithDbAsync(async db =>
        {
            // What Léonie wrote about Mélanie stays (published), without author; what Mélanie wrote about her goes.
            var review = await db.CareReviews.SingleAsync(r => r.CareRequestId == request.Id, Ct);
            Assert.Equal((null, melanie), (review.AuthorId, review.SubjectUserId));
            Assert.NotNull(review.PublishedAt);

            // The request itself is kept without creator (it was completed: untouched otherwise).
            var kept = await db.CareRequests.SingleAsync(r => r.Id == request.Id, Ct);
            Assert.Equal((CareRequestStatus.Completed, null), (kept.Status, kept.CreatedById));
        });
        var reviews = await (await SignInAsDemoAsync("demo-pierre-obrecht")).GetFromJsonAsync<JsonElement>($"/api/v1/users/{melanie}/reviews", Json, Ct);
        Assert.Equal(1, reviews.GetProperty("items").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, reviews.GetProperty("items")[0].GetProperty("author").ValueKind);
    }

    [Fact]
    public async Task The_photos_of_a_page_stay_without_uploader_and_a_page_left_without_owner_is_closed()
    {
        await GenerateAsync();
        var eugenie = await IdOfAsync("eugenie-walch");
        var (organization, files) = await WithDbAsync(async db =>
        {
            var page = await db.Organizations.SingleAsync(o => o.Name == "Pension du Sundgau", Ct);
            var names = (await db.Photos.Where(p => p.OrganizationId == page.Id).Select(p => new { p.FileName, p.ThumbnailFileName }).ToListAsync(Ct))
                .SelectMany(p => new[] { p.FileName, p.ThumbnailFileName }).ToList();
            return (page, names);
        });
        Assert.Equal(12, files.Count);

        await DeleteAsync("eugenie-walch");

        await AssertNoReferenceToAsync(eugenie);
        await WithDbAsync(async db =>
        {
            var page = await db.Organizations.SingleAsync(o => o.Id == organization.Id, Ct);
            Assert.Equal((OrganizationStatus.Closed, null), (page.Status, page.CreatedById));
            var photos = await db.Photos.Where(p => p.OrganizationId == organization.Id).ToListAsync(Ct);
            Assert.Equal(6, photos.Count);
            Assert.All(photos, p => Assert.Null(p.UploaderId));
        });

        // Their files stay: the page, and its photos, are kept.
        Assert.All(files, f => Assert.True(Exists(f)));
    }

    [Fact]
    public async Task Reports_made_and_received_stay_without_the_person_and_their_removed_content_goes_with_them()
    {
        await GenerateAsync();
        var kevin = await IdOfAsync("kevin-ritter");
        var laura = await IdOfAsync("laura-petit");
        var (removedSouvenirId, reportedBefore) = await WithDbAsync(async db => (
            await db.Souvenirs.Where(s => s.AuthorId == kevin && s.RemovedAt != null).Select(s => s.Id).SingleAsync(Ct),
            await db.Reports.CountAsync(Ct)));

        await DeleteAsync("kevin-ritter");
        await DeleteAsync("laura-petit");

        await AssertNoReferenceToAsync(kevin);
        await AssertNoReferenceToAsync(laura);
        await WithDbAsync(async db =>
        {
            // No report is lost; those about Kevin or by Laura lose that person, and keep their copy.
            Assert.Equal(reportedBefore, await db.Reports.CountAsync(Ct));
            var aboutHisSouvenir = await db.Reports.SingleAsync(r => r.ContentId == removedSouvenirId, Ct);
            Assert.Equal((null, null), (aboutHisSouvenir.ReporterId, aboutHisSouvenir.TargetUserId));
            Assert.Contains("voisine", aboutHisSouvenir.ContentSnapshot, StringComparison.Ordinal);
            Assert.False(await db.Souvenirs.AnyAsync(s => s.Id == removedSouvenirId, Ct));
        });

        // The administrator reads the report: the content no longer exists, its copy remains.
        var (admin, _) = await AdminAsync("admin");
        var report = await ReadJsonAsync(await admin.GetAsync($"/api/v1/admin/reports?status=Reviewed", Ct));
        var entry = report.EnumerateArray().Single(r => r.GetProperty("contentId").ValueKind == JsonValueKind.String && r.GetProperty("contentId").GetGuid() == removedSouvenirId);
        Assert.False(entry.GetProperty("content").GetProperty("exists").GetBoolean());
        Assert.Contains("voisine", entry.GetProperty("contentSnapshot").GetString(), StringComparison.Ordinal);
    }
}
