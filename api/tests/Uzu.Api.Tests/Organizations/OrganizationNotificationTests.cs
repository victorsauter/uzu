using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Infrastructure.Push;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// Spec §4.4, last row: join request received, membership accepted, organisation approved. V2 spec §4.15: what waits for the
/// administrators, and what they answered to the owner.
/// </summary>
public sealed class OrganizationNotificationTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    [Fact]
    public async Task Approving_an_organisation_notifies_its_owner_once()
    {
        var (owner, session) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var organization = await CreateOrganizationOkAsync(owner, "Club canin du lac");

        await ApproveAsync(organization.Id);
        await ApproveAsync(organization.Id);

        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal(session.User.Id, push.UserId);
        Assert.Equal("Organisation validée", push.Title);
        Assert.Equal("« Club canin du lac » est validée : tu peux y proposer des balades.", push.Body);
        Assert.Equal(
            new Dictionary<string, string>
            {
                ["type"] = "organization_approved",
                ["organizationId"] = organization.Id.ToString(),
                ["url"] = $"uzu://organizations/{organization.Id}",
            },
            push.Data);
    }

    [Fact]
    public async Task A_join_request_notifies_the_owner_and_educators()
    {
        var (owner, ownerSession) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner, "Club canin du lac");
        var (educator, educatorSession) = await SignedInAsync("educator", "Educator");
        await AddEducatorAsync(owner, organization.Id, educator);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        await RegisterDeviceAsync(owner, "owner");
        await RegisterDeviceAsync(educator, "educator");
        await RegisterDeviceAsync(member, "member");
        await WaitForNotificationsAsync();
        var before = Pushes.Count;
        var (alice, _) = await SignedInAsync("alice", "Alice");

        await RequestMembershipOkAsync(alice, organization.Id);

        var pushes = (await SentPushesAsync()).Skip(before).ToList();
        Assert.Equal(new[] { educatorSession.User.Id, ownerSession.User.Id }.Order(), pushes.Select(p => p.UserId).Order());
        Assert.All(pushes, p =>
        {
            Assert.Equal("membership_requested", p.Data["type"]);
            Assert.Equal("Nouvelle demande d'adhésion", p.Title);
            Assert.Equal("Alice demande à rejoindre « Club canin du lac ».", p.Body);
        });
    }

    [Fact]
    public async Task Accepting_a_request_notifies_the_new_member_only()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner, "Club canin du lac");
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        await RegisterDeviceAsync(alice, "alice");
        var request = await RequestMembershipOkAsync(alice, organization.Id);
        await WaitForNotificationsAsync();
        var before = Pushes.Count;

        await AcceptMembershipAsync(owner, organization.Id, request.Id);
        await AcceptMembershipAsync(owner, organization.Id, request.Id);

        var push = Assert.Single((await SentPushesAsync()).Skip(before));
        Assert.Equal((aliceSession.User.Id, "membership_accepted"), (push.UserId, push.Data["type"]));
        Assert.Equal("Adhésion acceptée", push.Title);
        Assert.Equal("Tu fais maintenant partie de « Club canin du lac ».", push.Body);
    }

    [Fact]
    public async Task Declining_a_request_notifies_no_one()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (alice, _) = await SignedInAsync("alice", "Alice");
        await RegisterDeviceAsync(alice, "alice");
        var request = await RequestMembershipOkAsync(alice, organization.Id);
        await WaitForNotificationsAsync();
        var before = Pushes.Count;

        await DeclineMembershipAsync(owner, organization.Id, request.Id);

        Assert.Empty((await SentPushesAsync()).Skip(before));
    }

    [Fact]
    public async Task Join_requests_follow_the_registrations_preference_and_a_validation_is_always_told()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        await owner.PutAsJsonAsync(
            "/api/v1/me/notification-preferences", new { registrations = false, walkChanges = true, messages = true, reminders = true }, Ct);
        var organization = await ApprovedOrganizationAsync(owner);
        var (alice, _) = await SignedInAsync("alice", "Alice");

        await RequestMembershipOkAsync(alice, organization.Id);

        Assert.Equal("organization_approved", Assert.Single(await SentPushesAsync()).Data["type"]);
    }

    private static readonly string[] AllOff = ["registrations", "walkChanges", "messages", "reminders", "social", "care"];

    /// <summary>A signed-in person with a device and every preference turned off: only what is always sent reaches them.</summary>
    private static async Task QuietDeviceAsync(HttpClient client, string name)
    {
        await RegisterDeviceAsync(client, name);
        var response = await client.PutAsJsonAsync("/api/v1/me/notification-preferences", AllOff.ToDictionary(p => p, _ => false), Ct);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync(Ct));
    }

    private async Task<PushMessage> OnlyPushAsync()
    {
        var push = Assert.Single(await SentPushesAsync());
        Factory.PushSender.Clear();
        return push;
    }

    [Fact]
    public async Task What_waits_is_told_to_the_administrators_except_the_author_without_a_name()
    {
        var (admin, adminSession) = await AdminAsync();
        await QuietDeviceAsync(admin, "admin");
        var (other, otherSession) = await AdminAsync("second-admin");
        await QuietDeviceAsync(other, "second-admin");
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");

        async Task AssertToldAsync(string title, string body, string type, string idKey, Guid id, string path, params Guid[] recipients)
        {
            var pushes = await SentPushesAsync();
            Assert.Equal(recipients.Order(), pushes.Select(p => p.UserId).Order());
            Assert.All(pushes, p =>
            {
                Assert.Equal((title, body), (p.Title, p.Body));
                Assert.Equal(new Dictionary<string, string> { ["type"] = type, [idKey] = id.ToString(), ["url"] = $"uzu://admin/{path}/{id}" }, p.Data);
            });
            Factory.PushSender.Clear();
        }

        var organization = await CreateOrganizationOkAsync(owner);
        Task AssertSubmittedAsync(Guid id, params Guid[] recipients) => AssertToldAsync(
            "Nouvelle organisation", "Une organisation attend ta validation.", "organization_submitted", "organizationId", id, "organizations", recipients);
        await AssertSubmittedAsync(organization.Id, adminSession.User.Id, otherSession.User.Id);

        // Sent again: the same text.
        await RejectAsync(admin, organization.Id);
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();
        await ResubmitOkAsync(owner, organization.Id);
        await AssertSubmittedAsync(organization.Id, adminSession.User.Id, otherSession.User.Id);

        await ApproveAsync(organization.Id);
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = "Amicale canine du lac" });
        await AssertToldAsync(
            "Changement demandé", "Une organisation demande à changer de nom ou de type.", "organization_change_requested",
            "changeRequestId", filed.Id, "organization-change-requests", adminSession.User.Id, otherSession.User.Id);

        // Their own organisation: only the other administrator is told.
        var own = await CreateOrganizationOkAsync(admin, "Pension du lac");
        await AssertSubmittedAsync(own.Id, otherSession.User.Id);
    }

    [Fact]
    public async Task A_refused_sending_tells_nobody()
    {
        var (admin, _) = await AdminAsync();
        await RegisterDeviceAsync(admin, "admin");
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        await FileChangeOkAsync(owner, organization.Id, new { name = "Amicale canine du lac" });
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        await AssertProblemAsync(
            await FileChangeAsync(owner, organization.Id, new { kind = "Kennel" }), HttpStatusCode.Conflict, "organization_change.already_pending");
        await AssertProblemAsync(await ResubmitAsync(owner, organization.Id), HttpStatusCode.Conflict, "organization.not_rejected");

        Assert.Empty(await SentPushesAsync());
    }

    [Theory]
    [InlineData(false, "Organisation refusée", "« Club canin du lac » n'est pas validée. Motif : Les photos montrent un autre club.")]
    [InlineData(true, "Validation retirée", "« Club canin du lac » n'est plus validée. Motif : Les photos montrent un autre club.")]
    public async Task A_refusal_or_a_withdrawal_is_told_once_to_the_owner_only_with_its_reason(bool withdrawn, string title, string body)
    {
        var (owner, session) = await SignedInAsync("owner", "Owner");
        var organization = withdrawn ? await ApprovedOrganizationAsync(owner) : await CreateOrganizationOkAsync(owner);
        if (withdrawn)
        {
            var (educator, _) = await SignedInAsync("educator", "Educator");
            await AddEducatorAsync(owner, organization.Id, educator);
            await RegisterDeviceAsync(educator, "educator");
        }

        await QuietDeviceAsync(owner, "owner");
        var (admin, _) = await AdminAsync();
        await RegisterDeviceAsync(admin, "admin");
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        await RejectAsync(admin, organization.Id, "Les photos montrent un autre club.");
        await RejectAsync(admin, organization.Id, "Un autre motif.");

        var push = await OnlyPushAsync();
        Assert.Equal((session.User.Id, title, body), (push.UserId, push.Title, push.Body));
        Assert.Equal(
            new Dictionary<string, string>
            {
                ["type"] = "organization_rejected",
                ["organizationId"] = organization.Id.ToString(),
                ["url"] = $"uzu://organizations/{organization.Id}",
            },
            push.Data);
    }

    [Theory]
    [InlineData("Amicale canine du lac", null, "« Club canin du lac » s'appelle maintenant « Amicale canine du lac ».", "« Club canin du lac » garde son nom.")]
    [InlineData(null, "Kennel", "Le type de « Club canin du lac » est maintenant « Pension ».", "« Club canin du lac » garde son type.")]
    [InlineData(
        "Amicale canine du lac",
        "OtherProfessional",
        "« Club canin du lac » s'appelle maintenant « Amicale canine du lac ». Son type est maintenant « Autre professionnel ».",
        "« Club canin du lac » garde son nom et son type.")]
    public async Task An_answer_to_a_change_request_is_told_once_to_the_owner(string? name, string? kind, string accepted, string kept)
    {
        var (owner, session) = await SignedInAsync("owner", "Owner");
        await QuietDeviceAsync(owner, "owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (admin, _) = await AdminAsync();
        Factory.PushSender.Clear();
        var toDecline = await FileChangeOkAsync(owner, organization.Id, new { name, kind });

        await DecidedAsync(await DeclineChangeAsync(admin, toDecline.Id, "Trop proche d'un autre club !"));
        await DecidedAsync(await DeclineChangeAsync(admin, toDecline.Id, "Un autre motif."));

        var declinedPush = await OnlyPushAsync();
        Assert.Equal((session.User.Id, "Changement refusé"), (declinedPush.UserId, declinedPush.Title));
        Assert.Equal($"{kept} Motif : Trop proche d'un autre club !", declinedPush.Body);

        var toAccept = await FileChangeOkAsync(owner, organization.Id, new { name, kind });
        await DecidedAsync(await AcceptChangeAsync(admin, toAccept.Id));
        await DecidedAsync(await AcceptChangeAsync(admin, toAccept.Id));

        var acceptedPush = await OnlyPushAsync();
        Assert.Equal((session.User.Id, "Changement accepté", accepted), (acceptedPush.UserId, acceptedPush.Title, acceptedPush.Body));
        foreach (var (push, type) in new[] { (declinedPush, "organization_change_declined"), (acceptedPush, "organization_change_accepted") })
        {
            Assert.Equal(
                new Dictionary<string, string>
                {
                    ["type"] = type,
                    ["organizationId"] = organization.Id.ToString(),
                    ["url"] = $"uzu://organizations/{organization.Id}",
                },
                push.Data);
        }
    }

    [Fact]
    public async Task An_administrator_who_decides_on_their_own_organisation_is_not_told()
    {
        var (admin, _) = await AdminAsync();
        await RegisterDeviceAsync(admin, "admin");
        var organization = await ApprovedOrganizationAsync(admin);
        var filed = await FileChangeOkAsync(admin, organization.Id, new { name = "Amicale canine du lac" });
        await DecidedAsync(await AcceptChangeAsync(admin, filed.Id));
        await RejectAsync(admin, organization.Id);

        Assert.Empty(await SentPushesAsync());
    }

    [Fact]
    public async Task A_decision_that_does_not_go_through_tells_nobody()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = "Amicale canine du lac" });
        var (admin, _) = await AdminAsync();
        Factory.PushSender.Clear();

        var response = await WhileTheRowIsHeldAsync(
            organization.Id, o => o.Name = "Corrigé en base", () => AcceptChangeAsync(admin, filed.Id));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.changed_since_review");
        Assert.Empty(await SentPushesAsync());
    }
}
