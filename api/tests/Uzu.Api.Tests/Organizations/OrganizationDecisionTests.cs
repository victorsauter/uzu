using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// V2 spec §4.14, ADR 0078: an administrator refuses an organisation or withdraws its approval with a reason, accepts or
/// declines a change request; the owner reads the answer and asks for a new validation. The random races are in
/// <c>WriteRaceTests</c>, the approval itself in <c>OrganizationApprovalTests</c>.
/// </summary>
public sealed class OrganizationDecisionTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    private const string NewName = "Amicale canine du lac";

    public static TheoryData<string> InvalidReasons => ["", "ab", "  ab  ", new string('a', 501)];

    public static TheoryData<string> ShortestAndLongestReasons => ["abc", new string('é', 500)];

    private Task<Organization> StoredAsync(Guid id) =>
        WithDbAsync(db => db.Organizations.AsNoTracking().SingleAsync(o => o.Id == id, Ct));

    private Task<OrganizationChangeRequest> StoredRequestAsync(Guid id) =>
        WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().SingleAsync(r => r.Id == id, Ct));

    private static DateTimeOffset Now => DateTimeOffset.UtcNow;

    // ---- Refusing an organisation, withdrawing an approval

    [Fact]
    public async Task A_refusal_is_dated_and_keeps_its_reason_and_repeating_it_changes_nothing()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();
        var before = Now.AddSeconds(-1);

        await RejectAsync(admin, organization.Id, "  Dis qui encadre les séances. ");

        var refused = await StoredAsync(organization.Id);
        Assert.Equal(
            (OrganizationStatus.Rejected, "Dis qui encadre les séances.", (DateTimeOffset?)null),
            (refused.Status, refused.RejectionReason, refused.ApprovedAt));
        Assert.InRange(Assert.NotNull(refused.RejectedAt), before, Now.AddSeconds(1));
        var page = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal((OrganizationStatus.Rejected, "Dis qui encadre les séances.", (DateTimeOffset?)null), (page.Status, page.RejectionReason, page.ApprovedAt));

        await RejectAsync(admin, organization.Id, "Un autre motif.");
        var again = await StoredAsync(organization.Id);
        Assert.Equal((refused.RejectionReason, refused.RejectedAt), (again.RejectionReason, again.RejectedAt));
    }

    [Fact]
    public async Task An_organisation_rejected_before_the_reasons_existed_keeps_none()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        await WithDbAsync(db => db.Organizations.ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Rejected), Ct));
        var (admin, _) = await AdminAsync();

        await RejectAsync(admin, organization.Id);

        var stored = await StoredAsync(organization.Id);
        Assert.Equal((null, null), (stored.RejectionReason, stored.RejectedAt));
        Assert.Null((await GetOrganizationAsync(owner, organization.Id)).RejectionReason);
    }

    [Theory]
    [MemberData(nameof(InvalidReasons))]
    public async Task A_refusal_requires_a_reason_of_3_to_500_characters(string reason)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        await AssertValidationProblemAsync(await RejectOrganizationAsync(admin, organization.Id, "Approved", reason), "reason");
        await AssertValidationProblemAsync(await DeclineChangeAsync(admin, filed.Id, reason), "reason");

        Assert.Equal(OrganizationStatus.Approved, (await StoredAsync(organization.Id)).Status);
        Assert.Equal(OrganizationChangeRequestStatus.Pending, (await StoredRequestAsync(filed.Id)).Status);
    }

    [Fact]
    public async Task A_refusal_without_a_body_or_a_reason_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        foreach (var url in new[] { $"/api/v1/admin/organizations/{organization.Id}/reject", $"/api/v1/admin/organization-change-requests/{filed.Id}/decline" })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync(url, null, Ct)).StatusCode);
            await AssertValidationProblemAsync(await admin.PostAsJsonAsync(url, new { }, Ct), "reason");
        }
    }

    [Fact]
    public async Task A_refusal_requires_the_status_read_which_is_pending_or_approved()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();
        var url = $"/api/v1/admin/organizations/{organization.Id}/reject";

        await AssertValidationProblemAsync(await admin.PostAsJsonAsync(url, new { reason = Reason }, Ct), "expectedStatus");
        foreach (var expectedStatus in new object?[] { null, "", "Rejected", "Closed", "Unknown", 0 })
        {
            await AssertValidationProblemAsync(await admin.PostAsJsonAsync(url, new { reason = Reason, expectedStatus }, Ct), "expectedStatus");
        }

        Assert.Equal(OrganizationStatus.Pending, (await StoredAsync(organization.Id)).Status);
    }

    [Theory]
    [MemberData(nameof(ShortestAndLongestReasons))]
    public async Task The_shortest_and_the_longest_reasons_are_kept_whole(string reason)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        await DecidedAsync(await DeclineChangeAsync(admin, filed.Id, reason));
        await RejectAsync(admin, organization.Id, reason);

        Assert.Equal(reason, (await StoredRequestAsync(filed.Id)).DecisionReason);
        Assert.Equal(reason, (await StoredAsync(organization.Id)).RejectionReason);
    }

    [Fact]
    public async Task A_new_approval_dates_itself_and_clears_the_earlier_refusal_and_a_repeat_changes_nothing()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var first = await StoredAsync(organization.Id);
        Assert.Equal(first.ApprovedAt, first.LastApprovedAt);
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);
        await ResubmitOkAsync(owner, organization.Id);
        var waiting = await StoredAsync(organization.Id);
        Assert.Equal((OrganizationStatus.Pending, Reason), (waiting.Status, waiting.RejectionReason));
        Assert.True(waiting.ResubmittedAt > waiting.RejectedAt && waiting.RejectedAt > first.LastApprovedAt);

        await ApproveAsync(organization.Id);

        var approved = await StoredAsync(organization.Id);
        Assert.Equal((OrganizationStatus.Approved, first.ApprovedAt), (approved.Status, approved.ApprovedAt));
        Assert.True(approved.LastApprovedAt > waiting.ResubmittedAt);
        Assert.Equal((null, null, null), (approved.RejectedAt, approved.RejectionReason, approved.ResubmittedAt));
        Assert.Null((await GetOrganizationAsync(owner, organization.Id)).RejectionReason);
        await ApproveAsync(organization.Id);
        Assert.Equal(approved.LastApprovedAt, (await StoredAsync(organization.Id)).LastApprovedAt);
    }

    /// <summary>The creation date that stands for an unknown first approval is never given as the date of the last one.</summary>
    [Fact]
    public async Task The_withdrawal_of_an_undated_approval_leaves_the_date_of_the_last_one_unknown()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        await WithDbAsync(db => db.Organizations.ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Approved), Ct));
        var (admin, _) = await AdminAsync();

        await RejectAsync(admin, organization.Id);

        var stored = await StoredAsync(organization.Id);
        Assert.Equal((stored.CreatedAt, (DateTimeOffset?)null), (stored.ApprovedAt, stored.LastApprovedAt));
        Assert.Equal(OrganizationEventKind.ApprovalWithdrawn, (await AdminReadAsync(admin, organization.Id)).LastEvent.Kind);
    }

    // ---- Answering a change request

    [Theory]
    [InlineData(NewName, null, NewName, OrganizationKind.Club)]
    [InlineData(null, "Kennel", "Club canin du lac", OrganizationKind.Kennel)]
    [InlineData(NewName, "Kennel", NewName, OrganizationKind.Kennel)]
    public async Task Accepting_applies_the_name_and_kind_together_everywhere(string? name, string? kind, string newName, OrganizationKind newKind)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var created = await CreateOrganizationAsync(owner, new { name = "Club canin du lac", kind = "Club", latitude = 45.8992, longitude = 6.1294 });
        var organization = (await created.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!;
        await ApproveAsync(organization.Id);
        var walk = await CreateWalkAsync(owner, ("organizationId", organization.Id));
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name, kind });
        var approvedAt = (await StoredAsync(organization.Id)).ApprovedAt;
        var (admin, adminSession) = await AdminAsync();

        var accepted = await DecidedAsync(await AcceptChangeAsync(admin, filed.Id));

        Assert.Equal((OrganizationChangeRequestStatus.Accepted, adminSession.User.Id, (string?)null), (accepted.Status, accepted.DecidedBy!.Id, accepted.DecisionReason));
        Assert.Equal((newName, newKind), (accepted.Organization.Name, accepted.Organization.Kind));
        Assert.InRange(Assert.NotNull(accepted.DecidedAt), accepted.CreatedAt, Now.AddSeconds(1));
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var page = await GetOrganizationAsync(visitor, organization.Id);
        Assert.Equal((newName, newKind, OrganizationStatus.Approved, approvedAt), (page.Name, page.Kind, page.Status, page.ApprovedAt));
        Assert.Equal(newName, (await GetWalkAsync(visitor, walk.Id)).Organization!.Name);
        foreach (var path in new[] { "organizations?query=lac", "search?q=lac", $"places?lat=45.8992&lng=6.1294&kinds={(newKind == OrganizationKind.Kennel ? "Kennel" : "Club")}" })
        {
            Assert.Contains(newName, await visitor.GetStringAsync($"/api/v1/{path}", Ct), StringComparison.Ordinal);
        }

        // An accepted request shows nowhere to the owner: the new name is in place.
        Assert.Null((await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
    }

    [Fact]
    public async Task Accepting_does_not_approve_again_an_organisation_whose_approval_was_withdrawn()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);
        var withdrawn = await StoredAsync(organization.Id);

        await DecidedAsync(await AcceptChangeAsync(admin, filed.Id));

        var stored = await StoredAsync(organization.Id);
        Assert.Equal(
            (NewName, OrganizationStatus.Rejected, withdrawn.RejectedAt, withdrawn.RejectionReason, withdrawn.LastApprovedAt),
            (stored.Name, stored.Status, stored.RejectedAt, stored.RejectionReason, stored.LastApprovedAt));
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        await AssertProblemAsync(await visitor.GetAsync($"/api/v1/organizations/{organization.Id}", Ct), HttpStatusCode.NotFound, "organization.not_found");
    }

    [Theory]
    [InlineData("Corrigé en base", OrganizationKind.Club)]
    [InlineData("Club canin du lac", OrganizationKind.Educator)]
    public async Task Accepting_is_refused_once_the_name_or_kind_in_force_is_not_the_one_the_request_recorded(string name, OrganizationKind kind)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        await WithDbAsync(db => db.Organizations.ExecuteUpdateAsync(s => s.SetProperty(o => o.Name, name).SetProperty(o => o.Kind, kind), Ct));
        var (admin, _) = await AdminAsync();

        await AssertProblemAsync(await AcceptChangeAsync(admin, filed.Id), HttpStatusCode.Conflict, "organization.changed_since_review");

        var stored = await StoredAsync(organization.Id);
        Assert.Equal((name, kind), (stored.Name, stored.Kind));
        Assert.Equal(OrganizationChangeRequestStatus.Pending, (await StoredRequestAsync(filed.Id)).Status);

        // It can still be declined, so the owner is not stuck.
        await DecidedAsync(await DeclineChangeAsync(admin, filed.Id));
    }

    [Fact]
    public async Task Declining_changes_nothing_in_the_organisation_and_the_owner_can_ask_again()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName, kind = "Kennel" });
        var (admin, adminSession) = await AdminAsync();

        var declined = await DecidedAsync(await DeclineChangeAsync(admin, filed.Id, "  Trop proche d'un autre club. "));

        Assert.Equal(
            (OrganizationChangeRequestStatus.Declined, "Trop proche d'un autre club.", adminSession.User.Id),
            (declined.Status, declined.DecisionReason, declined.DecidedBy!.Id));
        var page = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal(("Club canin du lac", OrganizationKind.Club, OrganizationStatus.Approved), (page.Name, page.Kind, page.Status));
        Assert.Equal(
            filed with { Status = OrganizationChangeRequestStatus.Declined, DecisionReason = "Trop proche d'un autre club.", DecidedAt = declined.DecidedAt },
            page.ChangeRequest);

        // Another request replaces the declined one, and stays the latest once withdrawn.
        var second = await FileChangeOkAsync(owner, organization.Id, new { name = "Ami du lac" });
        Assert.Equal(second, (await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
        await WithdrawChangeAsync(owner, organization.Id, second.Id);
        Assert.Null((await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
    }

    [Fact]
    public async Task A_declined_request_is_shown_for_30_days()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();
        await DecidedAsync(await DeclineChangeAsync(admin, filed.Id));

        async Task<Guid?> ShownOnceDecidedAsync(TimeSpan ago)
        {
            var decidedAt = Now - ago;
            await WithDbAsync(db => db.OrganizationChangeRequests.ExecuteUpdateAsync(s => s.SetProperty(r => r.DecidedAt, decidedAt), Ct));
            return (await GetOrganizationAsync(owner, organization.Id)).ChangeRequest?.Id;
        }

        Assert.Equal(filed.Id, await ShownOnceDecidedAsync(TimeSpan.FromDays(30) - TimeSpan.FromMinutes(5)));
        Assert.Null(await ShownOnceDecidedAsync(TimeSpan.FromDays(30) + TimeSpan.FromSeconds(1)));
    }

    [Fact]
    public async Task Repeating_an_answer_changes_nothing_and_the_other_one_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var first = await ApprovedOrganizationAsync(owner);
        var second = await ApprovedOrganizationAsync(owner, "Pension du lac");
        var toAccept = await FileChangeOkAsync(owner, first.Id, new { name = NewName });
        var toDecline = await FileChangeOkAsync(owner, second.Id, new { name = NewName });
        var (admin, adminSession) = await AdminAsync();
        var (other, _) = await AdminAsync("second-admin");
        var accepted = await DecidedAsync(await AcceptChangeAsync(admin, toAccept.Id));
        var declined = await DecidedAsync(await DeclineChangeAsync(admin, toDecline.Id));

        var acceptedAgain = await DecidedAsync(await AcceptChangeAsync(other, toAccept.Id));
        var declinedAgain = await DecidedAsync(await DeclineChangeAsync(other, toDecline.Id, "Un autre motif."));

        Assert.Equal((accepted.DecidedAt, adminSession.User.Id), (acceptedAgain.DecidedAt, acceptedAgain.DecidedBy!.Id));
        Assert.Equal((declined.DecidedAt, adminSession.User.Id, Reason), (declinedAgain.DecidedAt, declinedAgain.DecidedBy!.Id, declinedAgain.DecisionReason));
        await AssertProblemAsync(await DeclineChangeAsync(admin, toAccept.Id), HttpStatusCode.Conflict, "organization_change.not_pending");
        await AssertProblemAsync(await AcceptChangeAsync(admin, toDecline.Id), HttpStatusCode.Conflict, "organization_change.not_pending");
    }

    [Theory]
    [InlineData(OrganizationChangeRequestStatus.Withdrawn)]
    [InlineData(OrganizationChangeRequestStatus.Cancelled)]
    public async Task A_request_withdrawn_or_cancelled_is_no_longer_answered(OrganizationChangeRequestStatus status)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        Assert.Equal(
            HttpStatusCode.NoContent,
            (status == OrganizationChangeRequestStatus.Withdrawn
                ? await WithdrawChangeAsync(owner, organization.Id, filed.Id)
                : await owner.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        var (admin, _) = await AdminAsync();

        await AssertProblemAsync(await AcceptChangeAsync(admin, filed.Id), HttpStatusCode.Conflict, "organization_change.not_pending");
        await AssertProblemAsync(await DeclineChangeAsync(admin, filed.Id), HttpStatusCode.Conflict, "organization_change.not_pending");

        var stored = await StoredRequestAsync(filed.Id);
        Assert.Equal((status, null, null, null), (stored.Status, stored.DecidedAt, stored.DecidedById, stored.DecisionReason));
        Assert.Equal("Club canin du lac", (await StoredAsync(organization.Id)).Name);
    }

    [Fact]
    public async Task An_unknown_request_cannot_be_answered()
    {
        var (admin, _) = await AdminAsync();

        await AssertProblemAsync(await AcceptChangeAsync(admin, Guid.NewGuid()), HttpStatusCode.NotFound, "organization_change.not_found");
        await AssertProblemAsync(await DeclineChangeAsync(admin, Guid.NewGuid()), HttpStatusCode.NotFound, "organization_change.not_found");
    }

    [Fact]
    public async Task An_administrator_decides_on_their_own_organisation_and_the_answers_outlive_their_account()
    {
        var (admin, _) = await AdminAsync();
        var organization = await ApprovedOrganizationAsync(admin);
        var filed = await FileChangeOkAsync(admin, organization.Id, new { name = NewName });

        await DecidedAsync(await AcceptChangeAsync(admin, filed.Id));

        Assert.Equal(NewName, (await StoredAsync(organization.Id)).Name);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        var stored = await StoredRequestAsync(filed.Id);
        Assert.Equal((OrganizationChangeRequestStatus.Accepted, null, null), (stored.Status, stored.DecidedById, stored.RequestedById));
        Assert.NotNull(stored.DecidedAt);
        var (other, _) = await AdminAsync("second-admin");
        var read = Assert.Single((await AdminReadAsync(other, organization.Id)).ChangeRequests);
        Assert.Equal(filed.Id, read.Id);
    }

    // ---- Asking for a new validation

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task The_owner_sends_a_refused_or_withdrawn_organisation_again(bool withdrawn)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = withdrawn ? await ApprovedOrganizationAsync(owner) : await CreateOrganizationOkAsync(owner);
        var filed = withdrawn ? await FileChangeOkAsync(owner, organization.Id, new { name = NewName }) : null;
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);

        var page = await ResubmitOkAsync(owner, organization.Id);

        Assert.Equal((OrganizationStatus.Pending, Reason, filed), (page.Status, page.RejectionReason, page.ChangeRequest));
        Assert.InRange(Assert.NotNull(page.ResubmittedAt), page.CreatedAt, Now.AddSeconds(1));
        var read = await AdminReadAsync(admin, organization.Id);
        Assert.Equal((Reason, OrganizationEventKind.Resubmitted, page.ResubmittedAt), (read.RejectionReason, read.LastEvent.Kind, read.LastEvent.At));
        Assert.NotNull(read.RejectedAt);

        // Approved once: the name stays locked meanwhile. Never approved: still edited directly.
        var rename = await UpdateOrganizationAsync(owner, organization.Id, new { name = "Pension du lac" });
        Assert.Equal(withdrawn ? HttpStatusCode.Conflict : HttpStatusCode.OK, rename.StatusCode);
        await AssertProblemAsync(await ResubmitAsync(owner, organization.Id), HttpStatusCode.Conflict, "organization.not_rejected");
    }

    [Fact]
    public async Task Only_a_rejected_organisation_is_sent_again()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var pending = await CreateOrganizationOkAsync(owner);
        var approved = await ApprovedOrganizationAsync(owner, "Pension du lac");

        await AssertProblemAsync(await ResubmitAsync(owner, pending.Id), HttpStatusCode.Conflict, "organization.not_rejected");
        await AssertProblemAsync(await ResubmitAsync(owner, approved.Id), HttpStatusCode.Conflict, "organization.not_rejected");

        // A closed organisation has no owner left (account deletion): this one exists only here.
        await WithDbAsync(db => db.Organizations.Where(o => o.Id == pending.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Closed), Ct));
        await AssertProblemAsync(await ResubmitAsync(owner, pending.Id), HttpStatusCode.Conflict, "organization.closed");
        Assert.Null((await StoredAsync(approved.Id)).ResubmittedAt);
    }

    [Fact]
    public async Task Only_the_owner_asks_for_a_new_validation()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (educator, _) = await SignedInAsync("educator", "Educator");
        await AddEducatorAsync(owner, organization.Id, educator);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);

        foreach (var client in new[] { educator, member, admin })
        {
            await AssertProblemAsync(await ResubmitAsync(client, organization.Id), HttpStatusCode.Forbidden, "organization.forbidden");
        }

        await AssertProblemAsync(await ResubmitAsync(visitor, organization.Id), HttpStatusCode.NotFound, "organization.not_found");
        await AssertProblemAsync(await ResubmitAsync(owner, Guid.NewGuid()), HttpStatusCode.NotFound, "organization.not_found");
        Assert.Equal(OrganizationStatus.Rejected, (await StoredAsync(organization.Id)).Status);
    }

    [Fact]
    public async Task An_organisation_sent_again_counts_toward_the_three_that_may_wait()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var refused = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, refused.Id);
        var last = await CreateOrganizationOkAsync(owner, "Club 1");
        await CreateOrganizationOkAsync(owner, "Club 2");
        await CreateOrganizationOkAsync(owner, "Club 3");

        await AssertProblemAsync(await ResubmitAsync(owner, refused.Id), HttpStatusCode.Conflict, "organization.too_many_pending");
        Assert.Equal(OrganizationStatus.Rejected, (await StoredAsync(refused.Id)).Status);

        await ApproveAsync(last.Id);
        await ResubmitOkAsync(owner, refused.Id);
        await AssertProblemAsync(
            await CreateOrganizationAsync(owner, new { name = "Club 4", kind = "Club" }), HttpStatusCode.Conflict, "organization.too_many_pending");
    }

    // ---- A refusal or a withdrawal sent for a status that is no longer the current one

    /// <summary>What a refused decision must leave as it was.</summary>
    private async Task<(OrganizationStatus, DateTimeOffset?, DateTimeOffset?, DateTimeOffset?, DateTimeOffset?, string?)> DecisionOfAsync(Guid id)
    {
        var o = await StoredAsync(id);
        return (o.Status, o.ApprovedAt, o.LastApprovedAt, o.RejectedAt, o.ResubmittedAt, o.RejectionReason);
    }

    [Fact]
    public async Task A_refusal_never_withdraws_an_approval_given_since_the_organisation_was_read()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var before = await DecisionOfAsync(organization.Id);
        var (admin, _) = await AdminAsync();
        Factory.PushSender.Clear();

        await AssertProblemAsync(
            await RejectOrganizationAsync(admin, organization.Id, "Pending"), HttpStatusCode.Conflict, "organization.decided_meanwhile");

        Assert.Equal(before, await DecisionOfAsync(organization.Id));
        Assert.Empty(await SentPushesAsync());

        // Read again, its approval can be withdrawn.
        Assert.Equal(HttpStatusCode.OK, (await RejectOrganizationAsync(admin, organization.Id, "Approved")).StatusCode);
        Assert.Equal("Validation retirée", Assert.Single(await SentPushesAsync()).Title);
    }

    [Fact]
    public async Task A_withdrawal_never_refuses_an_organisation_withdrawn_then_sent_again_since_it_was_read()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id, "Premier motif.");
        await ResubmitOkAsync(owner, organization.Id);
        var before = await DecisionOfAsync(organization.Id);
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        await AssertProblemAsync(
            await RejectOrganizationAsync(admin, organization.Id, "Approved", "Second motif."), HttpStatusCode.Conflict, "organization.decided_meanwhile");

        Assert.Equal(before, await DecisionOfAsync(organization.Id));
        Assert.Empty(await SentPushesAsync());

        // Read again, it can be refused.
        Assert.Equal(HttpStatusCode.OK, (await RejectOrganizationAsync(admin, organization.Id, "Pending", "Second motif.")).StatusCode);
        Assert.Equal("Second motif.", (await StoredAsync(organization.Id)).RejectionReason);
        Assert.Single(await SentPushesAsync());
    }

    /// <summary>Already rejected is what both ask for: a repeat after a lost answer is not a conflict.</summary>
    [Theory]
    [InlineData("Pending")]
    [InlineData("Approved")]
    public async Task An_organisation_already_rejected_answers_both_without_a_change(string expectedStatus)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id, "Premier motif.");
        var before = await DecisionOfAsync(organization.Id);
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        Assert.Equal(HttpStatusCode.OK, (await RejectOrganizationAsync(admin, organization.Id, expectedStatus, "Second motif.")).StatusCode);

        Assert.Equal(before, await DecisionOfAsync(organization.Id));
        Assert.Empty(await SentPushesAsync());
    }

    // ---- What a decision reads after having waited for the row

    [Fact]
    public async Task A_refusal_that_waited_for_an_approval_does_not_withdraw_it()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();

        var response = await WhileTheRowIsHeldAsync(
            organization.Id, o => o.Approve(Now), () => RejectOrganizationAsync(admin, organization.Id, "Pending"));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.decided_meanwhile");
        var stored = await StoredAsync(organization.Id);
        Assert.Equal((OrganizationStatus.Approved, null, null), (stored.Status, stored.RejectedAt, stored.RejectionReason));
    }

    [Fact]
    public async Task A_withdrawal_that_waited_for_the_organisation_to_be_sent_again_does_not_refuse_it()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (admin, _) = await AdminAsync();

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o =>
            {
                o.Reject("Premier motif.", Now);
                (o.Status, o.ResubmittedAt) = (OrganizationStatus.Pending, Now);
            },
            () => RejectOrganizationAsync(admin, organization.Id, "Approved", "Second motif."));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.decided_meanwhile");
        var stored = await StoredAsync(organization.Id);
        Assert.Equal((OrganizationStatus.Pending, "Premier motif."), (stored.Status, stored.RejectionReason));
    }

    [Fact]
    public async Task An_acceptance_that_waited_for_the_withdrawal_of_the_request_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => o.Description = "Autre texte.",
            () => AcceptChangeAsync(admin, filed.Id),
            db => db.OrganizationChangeRequests.Where(r => r.Id == filed.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, OrganizationChangeRequestStatus.Withdrawn), Ct));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization_change.not_pending");
        Assert.Equal("Club canin du lac", (await StoredAsync(organization.Id)).Name);
    }

    [Fact]
    public async Task An_acceptance_that_waited_for_the_withdrawal_of_the_approval_does_not_undo_it()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        var response = await WhileTheRowIsHeldAsync(organization.Id, o => o.Reject(Reason, Now), () => AcceptChangeAsync(admin, filed.Id));

        Assert.Equal(OrganizationStatus.Rejected, (await DecidedAsync(response)).Organization.Status);
        var stored = await StoredAsync(organization.Id);
        Assert.Equal((NewName, OrganizationStatus.Rejected, Reason), (stored.Name, stored.Status, stored.RejectionReason));
    }

    [Fact]
    public async Task A_request_for_a_new_validation_that_waited_for_an_approval_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);

        var response = await WhileTheRowIsHeldAsync(organization.Id, o => o.Approve(Now), () => ResubmitAsync(owner, organization.Id));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.not_rejected");
        Assert.Equal((OrganizationStatus.Approved, null), ((await StoredAsync(organization.Id)).Status, (await StoredAsync(organization.Id)).ResubmittedAt));
    }

    /// <summary>
    /// A decision takes the administrator's own account before the organisation (V2 spec §4.11): while that account is being
    /// deleted, the decision waits for it, holding nothing, and is then refused.
    /// </summary>
    [Theory]
    [InlineData("approve")]
    [InlineData("reject")]
    [InlineData("accept")]
    [InlineData("decline")]
    public async Task A_decision_that_waited_for_the_deletion_of_the_administrators_account_is_refused(string decision)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, session) = await AdminAsync();

        var response = await WithDbAsync(async db =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(Ct);
            await db.Users.Where(u => u.Id == session.User.Id).ExecuteDeleteAsync(Ct);
            var pending = decision switch
            {
                "approve" => ApproveOrganizationAsync(admin, organization.Id, organization.Name, "Club"),
                "reject" => RejectOrganizationAsync(admin, organization.Id, "Approved"),
                "accept" => AcceptChangeAsync(admin, filed.Id),
                _ => DeclineChangeAsync(admin, filed.Id),
            };
            await WaitForLockWaitAsync("FOR KEY SHARE");

            // Nothing is held on the organisation meanwhile: this lock would fail otherwise.
            await db.Database.ExecuteSqlAsync($"SELECT id FROM organizations WHERE id = {organization.Id} FOR UPDATE NOWAIT", Ct);
            await transaction.CommitAsync(Ct);
            return await pending;
        });

        await AssertProblemAsync(response, HttpStatusCode.Unauthorized, "auth.unauthenticated");
        Assert.Equal(OrganizationChangeRequestStatus.Pending, (await StoredRequestAsync(filed.Id)).Status);
        Assert.Equal(OrganizationStatus.Approved, (await StoredAsync(organization.Id)).Status);
    }
}
