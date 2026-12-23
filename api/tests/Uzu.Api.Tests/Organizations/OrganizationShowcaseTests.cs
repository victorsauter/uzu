using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// Typed organisations and showcase pages (V2 spec §4.14, ADR 0054): kind, exact point, contacts, up to 10 photos managed by
/// the owner, and the photos as reportable content (kind <c>Photo</c>).
/// </summary>
public sealed class OrganizationShowcaseTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    private const string BeforeShowcase = "20261202034458_AddConversations";
    private const string Facts = "Cette photo est choquante.";

    private static object Kennel(string name = "Pension du Lac") => new
    {
        name,
        kind = "Kennel",
        city = "Annecy",
        latitude = 45.8992,
        longitude = 6.1294,
        addressLabel = "12 chemin des Prés, 74000 Annecy",
        phone = "+33 4 50 12 34 56",
        website = "https://www.pension-du-lac.fr",
        publicEmail = "contact@pension-du-lac.fr",
    };

    private static async Task<OrganizationDetailResponse> CreateKennelAsync(HttpClient owner, string name = "Pension du Lac")
    {
        var response = await CreateOrganizationAsync(owner, Kennel(name));
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!;
    }

    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, Guid id, object body) =>
        client.PatchAsJsonAsync($"/api/v1/organizations/{id}", body, Ct);

    private static async Task<OrganizationDetailResponse> PatchOkAsync(HttpClient client, Guid id, object body)
    {
        var response = await PatchAsync(client, id, body);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!;
    }

    private static Task<HttpResponseMessage> AttachAsync(HttpClient client, Guid organizationId, Guid photoId) =>
        client.PostAsJsonAsync($"/api/v1/organizations/{organizationId}/photos", new { photoId }, Ct);

    private static Task<HttpResponseMessage> DetachAsync(HttpClient client, Guid organizationId, Guid photoId) =>
        client.DeleteAsync($"/api/v1/organizations/{organizationId}/photos/{photoId}", Ct);

    /// <summary>Uploads a draft and attaches it to the page; returns the photo.</summary>
    private static async Task<PhotoResponse> AddPhotoAsync(HttpClient owner, Guid organizationId)
    {
        var draft = await PhotoDraftTests.UploadDraftAsync(owner);
        var response = await AttachAsync(owner, organizationId, draft.Id);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var attached = (await response.Content.ReadFromJsonAsync<PhotoResponse>(Json, Ct))!;
        Assert.Equal(draft, attached);
        return attached;
    }

    private static Task<HttpResponseMessage> ReportAsync(HttpClient reporter, Guid photoId) =>
        reporter.PostAsJsonAsync("/api/v1/reports", new { type = "InappropriateContent", facts = Facts, contentKind = "Photo", contentId = photoId }, Ct);

    private string StoredPath(string url) => Path.Combine(Factory.PhotoPath, url.Split('/')[^1]);

    [Fact]
    public async Task Kind_required_and_migrated()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");

        // Required at creation, and only the four kinds exist.
        await AssertValidationProblemAsync(await CreateOrganizationAsync(owner, new { name = "Sans type" }), "kind");
        await AssertValidationProblemAsync(await CreateOrganizationAsync(owner, new { name = "Type inconnu", kind = "Shop" }), "kind");
        await AssertValidationProblemAsync(await CreateOrganizationAsync(owner, new { name = "Type numérique", kind = 2 }), "kind");
        Assert.Equal(0, await WithDbAsync(db => db.Organizations.CountAsync(Ct)));

        foreach (var kind in Enum.GetValues<OrganizationKind>())
        {
            var created = await CreateOrganizationOkAsync(owner, $"Page {kind}", kind: kind.ToString());
            Assert.Equal(kind, created.Kind);
            Assert.Equal(kind, (await GetOrganizationAsync(owner, created.Id)).Kind);
            await ApproveAsync(created.Id);
        }

        // Changing it is the owner's right too, until the organisation is approved (OrganizationApprovalTests).
        var page = await CreateKennelAsync(owner);
        Assert.Equal(OrganizationKind.OtherProfessional, (await PatchOkAsync(owner, page.Id, new { kind = "OtherProfessional" })).Kind);
        await AssertValidationProblemAsync(await PatchAsync(owner, page.Id, new { kind = "Shop" }), "kind");

        await MigrateExistingOrganisationsAsync();
    }

    /// <summary>
    /// The migration turns every existing organisation into a <c>Club</c>, leaves no default on the column, and goes back
    /// (the photos of a page become drafts). Runs on its own database in the shared container.
    /// </summary>
    private async Task MigrateExistingOrganisationsAsync()
    {
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new UzuDbContext(options, TimeProvider.System);
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(BeforeShowcase, Ct);

        var alice = Guid.NewGuid();
        var pending = Guid.NewGuid();
        var approved = Guid.NewGuid();
        var created = new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at)
            VALUES ({alice}, 'Dev', 'alice', 'Alice', '', 'Active', {created});
            INSERT INTO organizations (id, name, description, status, created_by_id, created_at)
            VALUES ({pending}, 'Club en attente', '', 'Pending', {alice}, {created}),
                   ({approved}, 'Club validé', '', 'Approved', {alice}, {created});
            """,
            Ct);

        await migrator.MigrateAsync(cancellationToken: Ct);

        var kinds = await db.Database
            .SqlQuery<string>($"SELECT kind AS \"Value\" FROM organizations ORDER BY name")
            .ToListAsync(Ct);
        Assert.Equal(["Club", "Club"], kinds);
        var withDefault = await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'organizations' AND column_name = 'kind' AND column_default IS NOT NULL")
            .SingleAsync(Ct);
        Assert.Equal(0, withDefault);
        var draftIndex = await db.Database
            .SqlQuery<string>($"SELECT indexdef AS \"Value\" FROM pg_indexes WHERE indexname = {PhotoConfiguration.DraftsByCreationIndex}")
            .SingleAsync(Ct);
        Assert.Contains("organization_id IS NULL", draftIndex, StringComparison.Ordinal);

        // A page photo, then back: the photo stays (as a draft) and the index is the earlier one.
        var photo = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO photos (id, uploader_id, file_name, thumbnail_file_name, width, height, position, organization_id, created_at)
            VALUES ({photo}, {alice}, 'a.jpg', 'a-t.jpg', 10, 10, 0, {approved}, {created});
            """,
            Ct);
        await migrator.MigrateAsync(BeforeShowcase, Ct);
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM photos WHERE id = {photo}").SingleAsync(Ct));
        var keptColumns = await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'organizations' AND column_name = 'kind'")
            .SingleAsync(Ct);
        Assert.Equal(0, keptColumns);
        var earlierIndex = await db.Database
            .SqlQuery<string>($"SELECT indexdef AS \"Value\" FROM pg_indexes WHERE indexname = {PhotoConfiguration.DraftsByCreationIndex}")
            .SingleAsync(Ct);
        Assert.DoesNotContain("organization_id", earlierIndex, StringComparison.Ordinal);

        // And forward again.
        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(2, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM organizations WHERE kind = 'Club'").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    [Fact]
    public async Task Showcase_fields_are_stored_returned_and_updated()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");

        var created = await CreateKennelAsync(owner);

        Assert.Equal(OrganizationKind.Kennel, created.Kind);
        Assert.Equal((45.8992, 6.1294), (created.Latitude, created.Longitude));
        Assert.Equal("12 chemin des Prés, 74000 Annecy", created.AddressLabel);
        Assert.Equal(("+33 4 50 12 34 56", "https://www.pension-du-lac.fr", "contact@pension-du-lac.fr"), (created.Phone, created.Website, created.PublicEmail));
        Assert.Empty(created.Photos);

        // Without any of the optional fields, they are null.
        var plain = await CreateOrganizationOkAsync(owner, "Club simple");
        Assert.Equal(
            (OrganizationKind.Club, (double?)null, (double?)null, (string?)null, (string?)null, (string?)null, (string?)null),
            (plain.Kind, plain.Latitude, plain.Longitude, plain.AddressLabel, plain.Phone, plain.Website, plain.PublicEmail));

        // A partial update changes only what is sent; an empty string clears a text, the point is replaced as a pair.
        var afterMove = await PatchOkAsync(owner, created.Id, new { latitude = 45.9, longitude = 6.2, phone = "04 50 00 00 00", addressLabel = "  Nouvelle adresse  " });
        Assert.Equal((45.9, 6.2, "04 50 00 00 00", "Nouvelle adresse"), (afterMove.Latitude, afterMove.Longitude, afterMove.Phone, afterMove.AddressLabel));
        Assert.Equal(("https://www.pension-du-lac.fr", "contact@pension-du-lac.fr", OrganizationKind.Kennel), (afterMove.Website, afterMove.PublicEmail, afterMove.Kind));

        var afterClear = await PatchOkAsync(owner, created.Id, new { website = "", publicEmail = "  ", phone = "", addressLabel = "" });
        Assert.Equal(((string?)null, (string?)null, (string?)null, (string?)null), (afterClear.Website, afterClear.PublicEmail, afterClear.Phone, afterClear.AddressLabel));
        Assert.Equal((45.9, 6.2), (afterClear.Latitude, afterClear.Longitude));

        var stored = await WithDbAsync(db => db.Organizations.AsNoTracking().SingleAsync(o => o.Id == created.Id, Ct));
        Assert.Equal((6.2, 45.9), (stored.Location!.X, stored.Location.Y));
        Assert.Equal(4326, stored.Location.SRID);
    }

    [Fact]
    public async Task Owner_edits_showcase()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var (educator, _) = await SignedInAsync("educator", "Educator");
        var (stranger, _) = await SignedInAsync("stranger", "Stranger");
        var page = await CreateKennelAsync(owner);
        await ApproveAsync(page.Id);
        await AddEducatorAsync(owner, page.Id, educator);
        var draft = await PhotoDraftTests.UploadDraftAsync(owner);

        // Only the owner edits the page and its photos: an educator and a stranger alike get 403.
        foreach (var other in new[] { educator, stranger })
        {
            await AssertProblemAsync(await PatchAsync(other, page.Id, new { phone = "04 50 11 22 33" }), HttpStatusCode.Forbidden, "organization.forbidden");
            await AssertProblemAsync(await PatchAsync(other, page.Id, new { kind = "Club" }), HttpStatusCode.Forbidden, "organization.forbidden");
            var theirs = await PhotoDraftTests.UploadDraftAsync(other);
            await AssertProblemAsync(await AttachAsync(other, page.Id, theirs.Id), HttpStatusCode.Forbidden, "organization.forbidden");
        }

        Assert.Equal("+33 4 50 12 34 56", (await GetOrganizationAsync(stranger, page.Id)).Phone);

        // The owner adds photos in order of addition; the draft is no longer a draft.
        var first = await AttachAsync(owner, page.Id, draft.Id);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var second = await AddPhotoAsync(owner, page.Id);
        var third = await AddPhotoAsync(owner, page.Id);
        Assert.Equal([draft.Id, second.Id, third.Id], (await GetOrganizationAsync(stranger, page.Id)).Photos.Select(p => p.Id));
        var row = await WithDbAsync(db => db.Photos.AsNoTracking().SingleAsync(p => p.Id == draft.Id, Ct));
        Assert.Equal((page.Id, 0), (row.OrganizationId, row.Position));
        await AssertProblemAsync(await owner.DeleteAsync($"/api/v1/photos/{draft.Id}", Ct), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await AttachAsync(owner, page.Id, draft.Id), HttpStatusCode.NotFound, "photo.not_found");

        // Someone else's draft, an unknown photo, an unknown page: 404.
        var strangersDraft = await PhotoDraftTests.UploadDraftAsync(stranger);
        await AssertProblemAsync(await AttachAsync(owner, page.Id, strangersDraft.Id), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await AttachAsync(owner, page.Id, Guid.NewGuid()), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await AttachAsync(owner, Guid.NewGuid(), draft.Id), HttpStatusCode.NotFound, "organization.not_found");

        // At most 10: the 11th is refused, the draft stays a draft, and deleting one makes room.
        for (var i = 3; i < Organization.MaxPhotos; i++)
        {
            await AddPhotoAsync(owner, page.Id);
        }

        var eleventh = await PhotoDraftTests.UploadDraftAsync(owner);
        await AssertProblemAsync(await AttachAsync(owner, page.Id, eleventh.Id), HttpStatusCode.Conflict, "organization.photo_limit");
        Assert.Equal(Organization.MaxPhotos, (await GetOrganizationAsync(owner, page.Id)).Photos.Count);
        Assert.Contains(eleventh.Id, await WithDbAsync(db => db.Photos.Drafts().Select(p => p.Id).ToListAsync(Ct)));

        // Deleting: the owner only, files erased after the commit, the rest keeps its order.
        await AssertProblemAsync(await DetachAsync(stranger, page.Id, second.Id), HttpStatusCode.Forbidden, "organization.forbidden");
        await AssertProblemAsync(await DetachAsync(educator, page.Id, second.Id), HttpStatusCode.Forbidden, "organization.forbidden");
        Assert.True(File.Exists(StoredPath(second.Url)));
        Assert.Equal(HttpStatusCode.NoContent, (await DetachAsync(owner, page.Id, second.Id)).StatusCode);
        Assert.False(File.Exists(StoredPath(second.Url)));
        Assert.False(File.Exists(StoredPath(second.ThumbnailUrl)));
        Assert.False(File.Exists(StoredPath(second.SmallThumbnailUrl!)));
        Assert.DoesNotContain(second.Id, (await GetOrganizationAsync(owner, page.Id)).Photos.Select(p => p.Id));
        await AssertProblemAsync(await DetachAsync(owner, page.Id, second.Id), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await DetachAsync(owner, page.Id, strangersDraft.Id), HttpStatusCode.NotFound, "photo.not_found");
        Assert.Equal(HttpStatusCode.Created, (await AttachAsync(owner, page.Id, eleventh.Id)).StatusCode);
        var finalPhotos = (await GetOrganizationAsync(owner, page.Id)).Photos;
        Assert.Equal(draft.Id, finalPhotos[0].Id);
        Assert.Equal(eleventh.Id, finalPhotos[^1].Id);

        // The photo of another page cannot be deleted through this one.
        var other2 = await CreateKennelAsync(owner, "Autre pension");
        var otherPhoto = await AddPhotoAsync(owner, other2.Id);
        await AssertProblemAsync(await DetachAsync(owner, page.Id, otherPhoto.Id), HttpStatusCode.NotFound, "photo.not_found");
    }

    [Fact]
    public async Task A_page_that_is_not_approved_is_visible_to_its_members_only()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var (stranger, _) = await SignedInAsync("stranger", "Stranger");
        var page = await CreateKennelAsync(owner);
        await AddPhotoAsync(owner, page.Id);
        var draft = await PhotoDraftTests.UploadDraftAsync(stranger);

        // Pending: the owner sees and edits it; everyone else gets the 404 of an unknown page.
        Assert.Single((await GetOrganizationAsync(owner, page.Id)).Photos);
        await AssertProblemAsync(await stranger.GetAsync($"/api/v1/organizations/{page.Id}", Ct), HttpStatusCode.NotFound, "organization.not_found");
        await AssertProblemAsync(await AttachAsync(stranger, page.Id, draft.Id), HttpStatusCode.NotFound, "organization.not_found");
        await AssertProblemAsync(await PatchAsync(stranger, page.Id, new { phone = "04 50 11 22 33" }), HttpStatusCode.NotFound, "organization.not_found");

        await ApproveAsync(page.Id);
        var visible = await GetOrganizationAsync(stranger, page.Id);
        Assert.Equal(("https://www.pension-du-lac.fr", 1), (visible.Website, visible.Photos.Count));

        // Closed: nothing can be changed any more.
        await WithDbAsync(db => db.Organizations.Where(o => o.Id == page.Id).ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Closed), Ct));
        var photoId = (await GetOrganizationAsync(owner, page.Id)).Photos[0].Id;
        var fresh = await PhotoDraftTests.UploadDraftAsync(owner);
        await AssertProblemAsync(await AttachAsync(owner, page.Id, fresh.Id), HttpStatusCode.Conflict, "organization.closed");
        await AssertProblemAsync(await DetachAsync(owner, page.Id, photoId), HttpStatusCode.Conflict, "organization.closed");
    }

    [Fact]
    public async Task Contact_formats()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var page = await CreateKennelAsync(owner);

        var invalid = new (string Field, object Value)[]
        {
            ("phone", "abc"),
            ("phone", "12 34"),
            ("phone", "1234567890123456"),
            ("phone", "06-12-ab-34-56"),
            ("phone", "++33612345678"),
            ("phone", "06 12 34 56 78 +"),
            ("phone", new string('1', 31)),
            ("website", "http://www.pension-du-lac.fr"),
            ("website", "www.pension-du-lac.fr"),
            ("website", "ftp://pension-du-lac.fr"),
            ("website", "javascript:alert(1)"),
            ("website", "https://"),
            ("website", "https://user:secret@pension-du-lac.fr"),
            ("website", "https://pension du lac.fr"),
            ("website", "https://" + new string('a', 190) + ".fr"),
            ("publicEmail", "not-an-email"),
            ("publicEmail", "contact@pension"),
            ("publicEmail", "Jean <contact@pension-du-lac.fr>"),
            ("publicEmail", "contact@@pension-du-lac.fr"),
            ("publicEmail", "con tact@pension-du-lac.fr"),
            ("publicEmail", "@pension-du-lac.fr"),
            ("publicEmail", "contact@.fr"),
            ("publicEmail", new string('a', 310) + "@pension-du-lac.fr"),
            ("addressLabel", new string('a', 161)),
            ("latitude", 90.5),
            ("longitude", -180.5),
        };
        foreach (var (field, value) in invalid)
        {
            var body = new Dictionary<string, object> { ["kind"] = "Kennel", ["name"] = "Pension", [field] = value };
            var patch = new Dictionary<string, object> { [field] = value };
            if (field == "latitude")
            {
                body["longitude"] = 6.1;
                patch["longitude"] = 6.1;
            }
            else if (field == "longitude")
            {
                body["latitude"] = 45.9;
                patch["latitude"] = 45.9;
            }

            await AssertValidationProblemAsync(await CreateOrganizationAsync(owner, body), field);
            await AssertValidationProblemAsync(await PatchAsync(owner, page.Id, patch), field);
        }

        // A point comes as a pair.
        await AssertValidationProblemAsync(await CreateOrganizationAsync(owner, new { name = "Pension", kind = "Kennel", latitude = 45.9 }), "longitude");
        await AssertValidationProblemAsync(await CreateOrganizationAsync(owner, new { name = "Pension", kind = "Kennel", longitude = 6.1 }), "latitude");
        await AssertValidationProblemAsync(await PatchAsync(owner, page.Id, new { latitude = 45.9 }), "longitude");

        // Nothing was written by the refused requests.
        Assert.Equal(1, await WithDbAsync(db => db.Organizations.CountAsync(Ct)));
        var unchanged = await GetOrganizationAsync(owner, page.Id);
        Assert.Equal(("+33 4 50 12 34 56", "https://www.pension-du-lac.fr", "contact@pension-du-lac.fr", 45.8992), (unchanged.Phone, unchanged.Website, unchanged.PublicEmail, unchanged.Latitude));

        // Formats that are accepted.
        var ok = await PatchOkAsync(
            owner,
            page.Id,
            new { phone = "(04) 50.12.34-56", website = "HTTPS://Pension-du-Lac.fr/accueil?lang=fr#haut", publicEmail = "jean.dupont+pension@sous.domaine.fr", latitude = -90, longitude = 180 });
        Assert.Equal(("(04) 50.12.34-56", "jean.dupont+pension@sous.domaine.fr", -90d, 180d), (ok.Phone, ok.PublicEmail, ok.Latitude, ok.Longitude));
        Assert.Equal("HTTPS://Pension-du-Lac.fr/accueil?lang=fr#haut", ok.Website);
        Assert.Equal("+33 6 12 34 56 78", (await PatchOkAsync(owner, page.Id, new { phone = "+33 6 12 34 56 78" })).Phone);
    }

    [Fact]
    public async Task Photo_is_reportable()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var (reporter, _) = await SignedInAsync("reporter", "Reporter");
        var (admin, _) = await AdminAsync();
        var page = await CreateKennelAsync(owner);
        var photo = await AddPhotoAsync(owner, page.Id);
        var draft = await PhotoDraftTests.UploadDraftAsync(owner);

        // Pending page, draft: not readable by the reporter, so not reportable (404, like unknown content).
        await AssertProblemAsync(await ReportAsync(reporter, photo.Id), HttpStatusCode.NotFound, "photo.not_found");
        await ApproveAsync(page.Id);
        await AssertProblemAsync(await ReportAsync(reporter, draft.Id), HttpStatusCode.NotFound, "photo.not_found");

        // Approved page: any member can report its photo, not its uploader.
        var created = await ReportAsync(reporter, photo.Id);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var reportId = (await ReadJsonAsync(created)).GetProperty("id").GetGuid();
        await AssertProblemAsync(await ReportAsync(reporter, photo.Id), HttpStatusCode.Conflict, "report.duplicate");
        await AssertProblemAsync(await ReportAsync(owner, photo.Id), HttpStatusCode.Conflict, "report.self");

        var report = (await admin.GetFromJsonAsync<AdminReportResponse>($"/api/v1/admin/reports/{reportId}", Json, Ct))!;
        Assert.Equal((ReportContentKind.Photo, photo.Id), (report.ContentKind, report.ContentId));
        Assert.Equal([photo.Id], report.Content!.Photos.Select(p => p.Id));

        // Removal: the photo leaves the page at once; restoring brings it back.
        var removal = await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Contenu inapproprié" }, Ct);
        Assert.Equal(HttpStatusCode.OK, removal.StatusCode);
        Assert.Empty((await GetOrganizationAsync(reporter, page.Id)).Photos);
        Assert.Empty((await GetOrganizationAsync(owner, page.Id)).Photos);
        Assert.NotNull((await WithDbAsync(db => db.Photos.AsNoTracking().SingleAsync(p => p.Id == photo.Id, Ct))).RemovedAt);
        Assert.True(File.Exists(StoredPath(photo.Url)));
        await AssertProblemAsync(await DetachAsync(owner, page.Id, photo.Id), HttpStatusCode.NotFound, "photo.not_found");

        var restore = await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct);
        Assert.Equal(HttpStatusCode.OK, restore.StatusCode);
        Assert.Equal([photo.Id], (await GetOrganizationAsync(reporter, page.Id)).Photos.Select(p => p.Id));

        // A removed photo does not count toward the limit of 10.
        var removedAgain = await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Contenu inapproprié" }, Ct);
        Assert.Equal(HttpStatusCode.OK, removedAgain.StatusCode);
        for (var i = 0; i < Organization.MaxPhotos; i++)
        {
            await AddPhotoAsync(owner, page.Id);
        }

        Assert.Equal(Organization.MaxPhotos, (await GetOrganizationAsync(owner, page.Id)).Photos.Count);
    }

    [Fact]
    public async Task A_photo_of_a_page_that_is_no_longer_approved_cannot_be_reported()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var (reporter, _) = await SignedInAsync("reporter", "Reporter");
        var page = await CreateKennelAsync(owner);
        var photo = await AddPhotoAsync(owner, page.Id);
        await ApproveAsync(page.Id);
        await WithDbAsync(db => db.Organizations.Where(o => o.Id == page.Id).ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Closed), Ct));

        await AssertProblemAsync(await ReportAsync(reporter, photo.Id), HttpStatusCode.NotFound, "photo.not_found");
    }

    [Fact]
    public async Task Attached_photos_are_not_drafts_for_the_purge_the_index_and_the_constraint()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var page = await CreateKennelAsync(owner);
        var attached = await AddPhotoAsync(owner, page.Id);
        var draft = await PhotoDraftTests.UploadDraftAsync(owner);

        // The draft count ignores the attached photo (the limit of 20 is for pending drafts).
        Assert.Equal([draft.Id], await WithDbAsync(db => db.Photos.Drafts().Select(p => p.Id).ToListAsync(Ct)));

        // The purge deletes the stale draft and leaves the page photo.
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var job = ActivatorUtilities.CreateInstance<DraftPhotoPurgeJob>(scope.ServiceProvider, new FakeTimeProvider(DateTimeOffset.UtcNow.AddDays(2)));
            Assert.Equal(1, await job.RunAsync(Ct));
        }

        Assert.Equal([attached.Id], await WithDbAsync(db => db.Photos.Select(p => p.Id).ToListAsync(Ct)));
        Assert.True(File.Exists(StoredPath(attached.Url)));
        Assert.False(File.Exists(StoredPath(draft.Url)));

        // The partial index covers drafts only.
        var definition = await WithDbAsync(db => db.Database
            .SqlQuery<string>($"SELECT indexdef AS \"Value\" FROM pg_indexes WHERE indexname = {PhotoConfiguration.DraftsByCreationIndex}")
            .SingleAsync(Ct));
        Assert.Contains("souvenir_id IS NULL", definition, StringComparison.Ordinal);
        Assert.Contains("organization_id IS NULL", definition, StringComparison.Ordinal);

        // A photo belongs to one attachment at most: a souvenir photo cannot also be a page photo.
        var souvenirPhoto = await PhotoDraftTests.UploadDraftAsync(owner);
        var published = await owner.PostAsJsonAsync("/api/v1/souvenirs", new { photoIds = new[] { souvenirPhoto.Id }, audience = "Members" }, Ct);
        Assert.Equal(HttpStatusCode.Created, published.StatusCode);
        var both = await Assert.ThrowsAsync<PostgresException>(() => WithDbAsync(db => db.Database.ExecuteSqlAsync(
            $"UPDATE photos SET organization_id = {page.Id} WHERE id = {souvenirPhoto.Id}", Ct)));
        Assert.Equal(PhotoConfiguration.SingleAttachmentConstraint, both.ConstraintName);
    }

    [Fact]
    public async Task Deleting_the_account_of_the_owner_keeps_the_page_photos_without_uploader_and_deletes_the_drafts()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var page = await CreateKennelAsync(owner);
        await ApproveAsync(page.Id);
        var attached = await AddPhotoAsync(owner, page.Id);
        var draft = await PhotoDraftTests.UploadDraftAsync(owner);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // Spec §4.16: organisation photos uploaded are kept, uploader null; the draft goes with its files.
        var photos = await WithDbAsync(db => db.Photos.AsNoTracking().ToListAsync(Ct));
        var kept = Assert.Single(photos);
        Assert.Equal((attached.Id, page.Id, (Guid?)null), (kept.Id, kept.OrganizationId, kept.UploaderId));
        Assert.True(File.Exists(StoredPath(attached.Url)));
        Assert.False(File.Exists(StoredPath(draft.Url)));
        Assert.Equal(OrganizationStatus.Closed, (await WithDbAsync(db => db.Organizations.AsNoTracking().SingleAsync(Ct))).Status);
    }

    [Fact]
    public async Task Deleting_an_organisation_row_deletes_its_photo_rows()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var page = await CreateKennelAsync(owner);
        await AddPhotoAsync(owner, page.Id);
        var other = await CreateKennelAsync(owner, "Autre");
        var kept = await AddPhotoAsync(owner, other.Id);

        await WithDbAsync(db => db.Organizations.Where(o => o.Id == page.Id).ExecuteDeleteAsync(Ct));

        Assert.Equal([kept.Id], await WithDbAsync(db => db.Photos.Select(p => p.Id).ToListAsync(Ct)));
    }

    [Fact]
    public async Task Concurrent_attachments_keep_the_limit_and_attach_a_draft_once()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var page = await CreateKennelAsync(owner);
        var other = await CreateKennelAsync(owner, "Autre pension");

        // Twelve drafts at once on one page: ten win, two are refused, positions are distinct.
        var drafts = new List<PhotoResponse>();
        for (var i = 0; i < 12; i++)
        {
            drafts.Add(await PhotoDraftTests.UploadDraftAsync(owner));
        }

        var responses = await Task.WhenAll(drafts.Select(d => AttachAsync(owner, page.Id, d.Id)));

        Assert.Equal(Organization.MaxPhotos, responses.Count(r => r.StatusCode == HttpStatusCode.Created));
        Assert.Equal(2, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        var positions = await WithDbAsync(db => db.Photos.Where(p => p.OrganizationId == page.Id).Select(p => p.Position).ToListAsync(Ct));
        Assert.Equal(Enumerable.Range(0, Organization.MaxPhotos), positions.Order());

        // The same draft twice at once: one attaches it, the other finds it gone.
        var single = await PhotoDraftTests.UploadDraftAsync(owner);
        var both = await Task.WhenAll(AttachAsync(owner, other.Id, single.Id), AttachAsync(owner, other.Id, single.Id));
        Assert.Equal(1, both.Count(r => r.StatusCode == HttpStatusCode.Created));
        Assert.Equal(1, both.Count(r => r.StatusCode == HttpStatusCode.NotFound));
    }
}
