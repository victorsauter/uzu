using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// V2 spec §4.14, ADR 0078: what an administrator reads. The lists with their order and their last event, on dated rows and on
/// rows whose dates are not known, one organisation, the change requests, and who must never read a reason.
/// </summary>
public sealed class OrganizationAdministrationTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    private const string NewName = "Amicale canine du lac";

    /// <summary>The day 0 of the dated rows.</summary>
    private static readonly DateTimeOffset Start = new(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);

    private static DateTimeOffset Day(int day) => Start.AddDays(day);

    private static Task<List<AdminOrganizationResponse>> ListAsync(HttpClient admin, string query = "") =>
        admin.GetFromJsonAsync<List<AdminOrganizationResponse>>($"/api/v1/admin/organizations{query}", Json, Ct)!;

    private static Task<List<AdminOrganizationChangeRequestResponse>> ListChangesAsync(HttpClient admin, string query = "") =>
        admin.GetFromJsonAsync<List<AdminOrganizationChangeRequestResponse>>($"/api/v1/admin/organization-change-requests{query}", Json, Ct)!;

    private static async Task<AdminOrganizationChangeRequestDetailResponse> ReadChangeAsync(HttpClient admin, Guid requestId) =>
        (await admin.GetFromJsonAsync<AdminOrganizationChangeRequestDetailResponse>($"/api/v1/admin/organization-change-requests/{requestId}", Json, Ct))!;

    /// <summary>An organisation written with its dates; <paramref name="askedOn"/>: a change request that no longer waits.</summary>
    private Task DatedAsync(string name, OrganizationStatus status, int createdOn, Action<Organization>? dates = null, int? askedOn = null) =>
        WithDbAsync(async db =>
        {
            var organization = new Organization { Name = name, Kind = OrganizationKind.Club, Status = status };
            dates?.Invoke(organization);
            db.Organizations.Add(organization);
            var request = new OrganizationChangeRequest
            {
                OrganizationId = organization.Id,
                PreviousName = name,
                PreviousKind = OrganizationKind.Club,
                RequestedName = NewName,
                RequestedKind = OrganizationKind.Club,
                Status = OrganizationChangeRequestStatus.Withdrawn,
            };
            if (askedOn is not null)
            {
                db.OrganizationChangeRequests.Add(request);
            }

            // The creation date is stamped when the row is added.
            await db.SaveChangesAsync(Ct);
            organization.CreatedAt = Day(createdOn);
            request.CreatedAt = Day(askedOn ?? 0);
            await db.SaveChangesAsync(Ct);
        });

    [Fact]
    public async Task Every_list_but_the_waiting_one_puts_the_last_event_first()
    {
        await DatedAsync("sent", OrganizationStatus.Pending, 10);
        await DatedAsync("sent again", OrganizationStatus.Pending, 1, o => (o.RejectedAt, o.ResubmittedAt) = (Day(5), Day(12)));
        await DatedAsync("refused", OrganizationStatus.Rejected, 2, o => o.RejectedAt = Day(9));
        await DatedAsync("withdrawn", OrganizationStatus.Rejected, 1, o => (o.ApprovedAt, o.LastApprovedAt, o.RejectedAt) = (Day(2), Day(2), Day(11)));
        await DatedAsync("approved again", OrganizationStatus.Approved, 1, o => (o.ApprovedAt, o.LastApprovedAt) = (Day(2), Day(8)));
        await DatedAsync("closed", OrganizationStatus.Closed, 1, o => (o.ApprovedAt, o.LastApprovedAt, o.ClosedAt) = (Day(2), Day(2), Day(7)), askedOn: 6);
        await DatedAsync("asked", OrganizationStatus.Approved, 1, o => (o.ApprovedAt, o.LastApprovedAt) = (Day(3), Day(3)), askedOn: 13);
        await DatedAsync("asked, approved again since", OrganizationStatus.Approved, 1, o => (o.ApprovedAt, o.LastApprovedAt) = (Day(2), Day(14)), askedOn: 4);

        // Dates older than the feature: the place comes from the creation date, which is never given as the date of the event.
        await DatedAsync("refused, unknown", OrganizationStatus.Rejected, 6);
        await DatedAsync("withdrawn, unknown", OrganizationStatus.Rejected, 5, o => o.ApprovedAt = Day(5));
        await DatedAsync("withdrawn, only its approval known", OrganizationStatus.Rejected, 4, o => (o.ApprovedAt, o.LastApprovedAt) = (Day(15), Day(15)));
        await DatedAsync("approved, unknown", OrganizationStatus.Approved, 3, o => o.ApprovedAt = Day(3));
        await DatedAsync("approved, unknown, asked since", OrganizationStatus.Approved, 0, o => o.ApprovedAt = Day(0), askedOn: 16);
        await DatedAsync("closed, unknown", OrganizationStatus.Closed, 0, o => o.ApprovedAt = Day(0), askedOn: 17);
        var (admin, _) = await AdminAsync();

        (string Name, OrganizationEventKind Kind, DateTimeOffset? At)[] expected =
        [
            ("approved, unknown, asked since", OrganizationEventKind.ChangeRequested, Day(16)),
            ("asked, approved again since", OrganizationEventKind.Approved, Day(14)),
            ("asked", OrganizationEventKind.ChangeRequested, Day(13)),
            ("sent again", OrganizationEventKind.Resubmitted, Day(12)),
            ("withdrawn", OrganizationEventKind.ApprovalWithdrawn, Day(11)),
            ("sent", OrganizationEventKind.Submitted, Day(10)),
            ("refused", OrganizationEventKind.Rejected, Day(9)),
            ("approved again", OrganizationEventKind.Approved, Day(8)),
            ("closed", OrganizationEventKind.Closed, Day(7)),
            ("refused, unknown", OrganizationEventKind.Rejected, null),
            ("withdrawn, unknown", OrganizationEventKind.ApprovalWithdrawn, null),
            ("withdrawn, only its approval known", OrganizationEventKind.ApprovalWithdrawn, null),
            ("approved, unknown", OrganizationEventKind.Approved, null),
            ("closed, unknown", OrganizationEventKind.Closed, null),
        ];
        var all = await ListAsync(admin, "?status=All");
        Assert.Equal(expected, all.Select(o => (o.Name, o.LastEvent.Kind, o.LastEvent.At)));
        Assert.All(all, o => Assert.False(o.ChangeRequested));

        foreach (var status in new[] { OrganizationStatus.Approved, OrganizationStatus.Rejected, OrganizationStatus.Closed })
        {
            var names = all.Where(o => o.Status == status).Select(o => o.Name).ToList();
            Assert.NotEmpty(names);
            Assert.Equal(names, (await ListAsync(admin, $"?status={status}")).Select(o => o.Name));
        }

        Assert.Equal(expected.Take(3).Select(e => e.Name), (await ListAsync(admin, "?status=All&limit=3")).Select(o => o.Name));
    }

    [Fact]
    public async Task The_waiting_list_puts_the_oldest_sending_first_whatever_was_asked_since()
    {
        await DatedAsync("sent on day 3", OrganizationStatus.Pending, 3);
        await DatedAsync("sent again on day 4", OrganizationStatus.Pending, 0, o => (o.RejectedAt, o.ResubmittedAt) = (Day(2), Day(4)));
        await DatedAsync("sent again on day 2", OrganizationStatus.Pending, 1, o => (o.ApprovedAt, o.ResubmittedAt) = (Day(1), Day(2)), askedOn: 9);
        await DatedAsync("approved", OrganizationStatus.Approved, 0, o => (o.ApprovedAt, o.LastApprovedAt) = (Day(1), Day(1)));
        var (admin, _) = await AdminAsync();

        var waiting = await ListAsync(admin);

        Assert.Equal(["sent again on day 2", "sent on day 3", "sent again on day 4"], waiting.Select(o => o.Name));
        Assert.Equal([Day(2), null, Day(4)], waiting.Select(o => o.ResubmittedAt));
        Assert.Equal((OrganizationEventKind.ChangeRequested, (DateTimeOffset?)Day(9)), (waiting[0].LastEvent.Kind, waiting[0].LastEvent.At));
        Assert.Equal(waiting.Select(o => o.Id), (await ListAsync(admin, "?status=Pending")).Select(o => o.Id));
    }

    [Fact]
    public async Task An_edit_a_member_and_a_repeated_decision_are_not_events()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (admin, _) = await AdminAsync();
        var before = Assert.Single(await ListAsync(admin, "?status=All")).LastEvent;
        Assert.Equal(OrganizationEventKind.Approved, before.Kind);

        await UpdateOrganizationAsync(owner, organization.Id, new { description = "Autre texte." });
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        await ApproveAsync(organization.Id);

        Assert.Equal(before, Assert.Single(await ListAsync(admin, "?status=All")).LastEvent);
    }

    /// <summary>Only the sending is an event: neither the answer nor the withdrawal of the request moves the organisation.</summary>
    [Theory]
    [InlineData("accept")]
    [InlineData("decline")]
    [InlineData("withdraw")]
    public async Task A_change_request_stays_the_last_event_at_the_date_it_was_sent_once_it_no_longer_waits(string answer)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();
        var waiting = Assert.Single(await ListAsync(admin, "?status=Approved"));
        Assert.Equal(new OrganizationEventResponse(OrganizationEventKind.ChangeRequested, filed.CreatedAt), waiting.LastEvent);
        Assert.True(waiting.ChangeRequested);

        var response = answer switch
        {
            "accept" => await AcceptChangeAsync(admin, filed.Id),
            "decline" => await DeclineChangeAsync(admin, filed.Id),
            _ => await WithdrawChangeAsync(owner, organization.Id, filed.Id),
        };
        Assert.True(response.IsSuccessStatusCode);

        var listed = Assert.Single(await ListAsync(admin, "?status=Approved"));
        Assert.Equal(waiting.LastEvent, listed.LastEvent);
        Assert.False(listed.ChangeRequested);
    }

    [Fact]
    public async Task An_unknown_filter_or_a_limit_out_of_range_is_refused()
    {
        var (admin, _) = await AdminAsync();

        foreach (var list in new[] { "organizations", "organization-change-requests" })
        {
            await AssertProblemAsync(await admin.GetAsync($"/api/v1/admin/{list}?status=Unknown", Ct), HttpStatusCode.BadRequest, "request.invalid");
            await AssertValidationProblemAsync(await admin.GetAsync($"/api/v1/admin/{list}?limit=101", Ct), "limit");
        }

        await AssertProblemAsync(
            await admin.GetAsync("/api/v1/admin/organization-change-requests?status=All", Ct), HttpStatusCode.BadRequest, "request.invalid");
    }

    [Fact]
    public async Task An_administrator_reads_an_organisation_with_its_page_its_people_and_its_history()
    {
        var (owner, ownerSession) = await SignedInAsync("owner", "Owner");
        var created = await CreateOrganizationAsync(owner, new
        {
            name = "Club canin du lac",
            kind = "Club",
            city = "Annecy",
            description = "Éducation positive.",
            latitude = 45.8992,
            longitude = 6.1294,
            addressLabel = "3 quai du Lac, Annecy",
            phone = "04 50 11 22 33",
            website = "https://www.example.org",
            publicEmail = "contact@example.org",
        });
        var id = (await created.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!.Id;
        var draft = await PhotoDraftTests.UploadDraftAsync(owner);
        Assert.Equal(HttpStatusCode.Created, (await owner.PostAsJsonAsync($"/api/v1/organizations/{id}/photos", new { photoId = draft.Id }, Ct)).StatusCode);
        await ApproveAsync(id);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, id, member);
        var (admin, _) = await AdminAsync();
        var declined = await FileChangeOkAsync(owner, id, new { name = NewName });
        await DecidedAsync(await DeclineChangeAsync(admin, declined.Id, "Trop proche d'un autre club."));
        var waiting = await FileChangeOkAsync(owner, id, new { kind = "Educator" });
        await RejectAsync(admin, id, "Les photos montrent un autre club.");

        var read = await AdminReadAsync(admin, id);

        Assert.Equal(
            ("Club canin du lac", OrganizationKind.Club, "Annecy", "Éducation positive.", OrganizationStatus.Rejected, 2),
            (read.Name, read.Kind, read.City, read.Description, read.Status, read.MemberCount));
        Assert.Equal((ownerSession.User.Id, ownerSession.User.Id), (read.CreatedBy!.Id, read.Owner!.Id));
        Assert.Equal(("3 quai du Lac, Annecy", 45.8992, 6.1294), (read.AddressLabel, read.Latitude, read.Longitude));
        Assert.Equal(("04 50 11 22 33", "https://www.example.org", "contact@example.org"), (read.Phone, read.Website, read.PublicEmail));
        Assert.Equal(draft, Assert.Single(read.Photos));
        Assert.Equal("Les photos montrent un autre club.", read.RejectionReason);
        Assert.NotNull(read.RejectedAt);
        Assert.Equal(read.ApprovedAt, read.LastApprovedAt);
        Assert.Equal(new OrganizationEventResponse(OrganizationEventKind.ApprovalWithdrawn, read.RejectedAt), read.LastEvent);
        Assert.True(read.ChangeRequested);
        Assert.Equal([waiting.Id, declined.Id], read.ChangeRequests.Select(r => r.Id));
        Assert.Equal((OrganizationChangeRequestStatus.Declined, "Trop proche d'un autre club."), (read.ChangeRequests[1].Status, read.ChangeRequests[1].DecisionReason));

        await AssertProblemAsync(await admin.GetAsync($"/api/v1/admin/organizations/{Guid.NewGuid()}", Ct), HttpStatusCode.NotFound, "organization.not_found");
    }

    [Fact]
    public async Task A_closed_organisation_has_no_owner_and_the_date_of_its_closing()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        await owner.DeleteAsync("/api/v1/me", Ct);
        var (admin, _) = await AdminAsync();

        var read = await AdminReadAsync(admin, organization.Id);

        Assert.Equal((OrganizationStatus.Closed, null, null), (read.Status, read.Owner, read.CreatedBy));
        Assert.Equal(OrganizationEventKind.Closed, read.LastEvent.Kind);
        Assert.InRange(Assert.NotNull(read.LastEvent.At), Assert.NotNull(read.LastApprovedAt), DateTimeOffset.UtcNow.AddSeconds(1));
    }

    [Fact]
    public async Task Change_requests_are_listed_oldest_first_in_one_status_with_their_organisation_and_people()
    {
        var (owner, ownerSession) = await SignedInAsync("owner", "Owner");
        var first = await ApprovedOrganizationAsync(owner);
        var second = await ApprovedOrganizationAsync(owner, "Pension du lac");
        var older = await FileChangeOkAsync(owner, second.Id, new { name = NewName });
        var newer = await FileChangeOkAsync(owner, first.Id, new { kind = "Kennel" });
        var (admin, adminSession) = await AdminAsync();

        var waiting = await ListChangesAsync(admin);

        Assert.Equal([older.Id, newer.Id], waiting.Select(r => r.Id));
        Assert.Equal(waiting[0], (await ListChangesAsync(admin, "?status=Pending&limit=1")).Single());
        Assert.Equal((second.Id, "Pension du lac", OrganizationKind.Club, OrganizationStatus.Approved),
            (waiting[0].Organization.Id, waiting[0].Organization.Name, waiting[0].Organization.Kind, waiting[0].Organization.Status));
        Assert.Equal(("Pension du lac", NewName, OrganizationKind.Club), (waiting[0].PreviousName, waiting[0].RequestedName, waiting[0].RequestedKind));
        Assert.Equal((ownerSession.User.Id, null, null), (waiting[0].RequestedBy!.Id, waiting[0].DecidedBy, waiting[0].DecidedAt));

        await DecidedAsync(await DeclineChangeAsync(admin, older.Id));
        Assert.Equal([newer.Id], (await ListChangesAsync(admin)).Select(r => r.Id));
        var declined = Assert.Single(await ListChangesAsync(admin, "?status=Declined"));
        Assert.Equal((older.Id, adminSession.User.Id, Reason), (declined.Id, declined.DecidedBy!.Id, declined.DecisionReason));
    }

    [Fact]
    public async Task A_change_request_is_read_with_the_earlier_ones_and_the_values_in_force()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var other = await ApprovedOrganizationAsync(owner, "Pension du lac");
        await FileChangeOkAsync(owner, other.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();
        var first = await FileChangeOkAsync(owner, organization.Id, new { name = "École officielle" });
        await DecidedAsync(await DeclineChangeAsync(admin, first.Id));
        var second = await FileChangeOkAsync(owner, organization.Id, new { name = "Ami du lac" });
        await WithdrawChangeAsync(owner, organization.Id, second.Id);
        var third = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        await WithDbAsync(db => db.Organizations.Where(o => o.Id == organization.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Name, "Corrigé en base"), Ct));

        var read = await ReadChangeAsync(admin, third.Id);

        Assert.Equal((third.Id, "Club canin du lac", NewName), (read.Id, read.PreviousName, read.RequestedName));
        Assert.Equal("Corrigé en base", read.Organization.Name);
        Assert.Equal(
            [(second.Id, OrganizationChangeRequestStatus.Withdrawn, null), (first.Id, OrganizationChangeRequestStatus.Declined, Reason)],
            read.EarlierRequests.Select(r => (r.Id, r.Status, r.DecisionReason)));
        Assert.Equal([first.Id], (await ReadChangeAsync(admin, second.Id)).EarlierRequests.Select(r => r.Id));
        await AssertProblemAsync(
            await admin.GetAsync($"/api/v1/admin/organization-change-requests/{Guid.NewGuid()}", Ct), HttpStatusCode.NotFound, "organization_change.not_found");
    }

    /// <summary>Read on the raw JSON of every page that shows an organisation, so that a leak under another name would show too.</summary>
    [Fact]
    public async Task The_reasons_and_a_declined_request_reach_the_owner_only()
    {
        const string RejectionReason = "Motif du retrait : photos.";
        const string DeclineReason = "Motif du refus : nom.";
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (educator, _) = await SignedInAsync("educator", "Educator");
        await AddEducatorAsync(owner, organization.Id, educator);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var walk = await CreateWalkAsync(owner, ("organizationId", organization.Id));
        var (admin, _) = await AdminAsync();
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        await DecidedAsync(await DeclineChangeAsync(admin, filed.Id, DeclineReason));

        async Task AssertHiddenAsync(HttpClient client, HttpStatusCode page)
        {
            foreach (var path in new[] { $"organizations/{organization.Id}", "me/organizations", "organizations?query=lac", $"walks/{walk.Id}" })
            {
                var response = await client.GetAsync($"/api/v1/{path}", Ct);
                Assert.Equal(path.StartsWith("organizations/", StringComparison.Ordinal) ? page : HttpStatusCode.OK, response.StatusCode);
                var body = await response.Content.ReadAsStringAsync(Ct);
                Assert.DoesNotContain("Motif du", body, StringComparison.Ordinal);
                Assert.DoesNotContain(NewName, body, StringComparison.Ordinal);
                Assert.DoesNotContain(filed.Id.ToString(), body, StringComparison.Ordinal);
            }
        }

        // While it is approved, everyone opens the page.
        foreach (var client in new[] { educator, member, visitor, admin })
        {
            await AssertHiddenAsync(client, HttpStatusCode.OK);
        }

        await RejectAsync(admin, organization.Id, RejectionReason);
        foreach (var client in new[] { educator, member, admin })
        {
            await AssertHiddenAsync(client, HttpStatusCode.OK);
            var page = await client.GetFromJsonAsync<JsonElement>($"/api/v1/organizations/{organization.Id}", Json, Ct);
            Assert.Equal(JsonValueKind.Null, page.GetProperty("rejectionReason").ValueKind);
            Assert.Equal(JsonValueKind.Null, page.GetProperty("changeRequest").ValueKind);
            Assert.Equal(JsonValueKind.String, page.GetProperty("approvedAt").ValueKind);
        }

        await AssertHiddenAsync(visitor, HttpStatusCode.NotFound);
        var mine = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal((RejectionReason, DeclineReason), (mine.RejectionReason, mine.ChangeRequest!.DecisionReason));

        // The owner is not an administrator: the other reads stay closed to them too.
        foreach (var path in new[] { $"organizations/{organization.Id}", "organizations?status=All", "organization-change-requests?status=Declined", $"organization-change-requests/{filed.Id}" })
        {
            foreach (var client in new[] { owner, educator, member, visitor })
            {
                await AssertProblemAsync(await client.GetAsync($"/api/v1/admin/{path}", Ct), HttpStatusCode.Forbidden, "admin.forbidden");
            }
        }
    }

    [Fact]
    public async Task Everyone_who_opens_the_page_reads_when_it_was_approved_and_sent_again()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var approvedAt = Assert.NotNull((await GetOrganizationAsync(visitor, organization.Id)).ApprovedAt);
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);

        var sentAgain = await ResubmitOkAsync(owner, organization.Id);

        Assert.NotNull(sentAgain.ResubmittedAt);
        var seen = await GetOrganizationAsync(member, organization.Id);
        Assert.Equal((OrganizationStatus.Pending, approvedAt, sentAgain.ResubmittedAt), (seen.Status, seen.ApprovedAt, seen.ResubmittedAt));
    }
}
