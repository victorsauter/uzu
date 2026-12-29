using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Organizations;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Walks;

/// <summary>
/// Writes that do not take the walk lock (cancelling a registration, deleting a dog, leaving an
/// organisation) racing the organizer's decisions and capacity changes (ADR 0037), and an organisation's update
/// racing its approval, its change requests and the administrators' decisions racing one another and its closing (ADR 0078). Each test starts
/// many pairs of requests together and checks an invariant that a blind overwrite would break.
/// </summary>
public sealed class WriteRaceTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    private const int Pairs = 10;

    /// <summary>Runs every pair of requests at the same time and returns the responses, pair by pair.</summary>
    private static async Task<(HttpResponseMessage First, HttpResponseMessage Second)[]> RaceAsync<T>(
        IEnumerable<T> items, Func<T, Task<HttpResponseMessage>> first, Func<T, Task<HttpResponseMessage>> second)
    {
        using var start = new SemaphoreSlim(0);
        var list = items.ToList();
        var races = list.Select(async item =>
        {
            await start.WaitAsync(Ct);
            var a = first(item);
            var b = second(item);
            return (await a, await b);
        }).ToList();
        start.Release(list.Count);
        return await Task.WhenAll(races);
    }

    /// <summary>Owners with one medium dog each, and a pending registration of it on <paramref name="walkId"/>.</summary>
    private async Task<List<(HttpClient Client, Guid DogId, Guid RegistrationId)>> PendingRequestsAsync(Guid walkId)
    {
        var requests = new List<(HttpClient, Guid, Guid)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _, dog) = await DogOwnerAsync($"user{i}");
            var registration = Assert.Single(await RegisterOkAsync(client, walkId, dog.Id));
            Assert.Equal(RegistrationStatus.Pending, registration.Status);
            requests.Add((client, dog.Id, registration.Id));
        }

        return requests;
    }

    private static async Task AssertOneOfAsync(HttpResponseMessage response, params (HttpStatusCode Status, string? Code)[] allowed)
    {
        var body = await response.Content.ReadAsStringAsync(Ct);
        var code = response.Content.Headers.ContentType?.MediaType == "application/problem+json"
            ? System.Text.Json.JsonDocument.Parse(body).RootElement.GetProperty("code").GetString()
            : null;
        Assert.True(allowed.Contains((response.StatusCode, code)), $"Unexpected {(int)response.StatusCode} {code}: {body}");
    }

    [Fact]
    public async Task An_acceptance_never_revives_a_registration_its_author_cancelled()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer, ("maxDogs", 50), ("access", "Approval"));
        var requests = await PendingRequestsAsync(walk.Id);

        var results = await RaceAsync(
            requests,
            r => CancelRegistrationAsync(r.Client, walk.Id, r.RegistrationId),
            r => AcceptAsync(organizer, walk.Id, r.RegistrationId));

        foreach (var (cancel, accept) in results)
        {
            Assert.Equal(HttpStatusCode.NoContent, cancel.StatusCode);
            await AssertOneOfAsync(accept, (HttpStatusCode.OK, null), (HttpStatusCode.Conflict, "registration.not_active"));
        }

        // Whatever the order, the author's cancellation is the last word.
        Assert.Equal(Pairs, await WithDbAsync(db => db.Registrations.CountAsync(r => r.Status == RegistrationStatus.Cancelled, Ct)));
        Assert.Equal(0, (await GetWalkAsync(organizer, walk.Id)).AcceptedDogsCount);
    }

    [Fact]
    public async Task A_cancellation_never_overwrites_a_decline_and_a_decline_never_overwrites_a_cancellation()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer, ("maxDogs", 50), ("access", "Approval"));
        var requests = await PendingRequestsAsync(walk.Id);

        var results = await RaceAsync(
            requests,
            r => CancelRegistrationAsync(r.Client, walk.Id, r.RegistrationId),
            r => DeclineAsync(organizer, walk.Id, r.RegistrationId));

        var statuses = await WithDbAsync(db => db.Registrations.ToDictionaryAsync(r => r.Id, r => r.Status, Ct));
        foreach (var ((cancel, decline), request) in results.Zip(requests))
        {
            // Exactly one of the two wins, and the stored status is the winner's.
            var cancelled = cancel.StatusCode == HttpStatusCode.NoContent;
            var declined = decline.StatusCode == HttpStatusCode.OK;
            Assert.True(cancelled ^ declined, $"cancel {cancel.StatusCode}, decline {decline.StatusCode}");
            await AssertOneOfAsync(cancelled ? decline : cancel, (HttpStatusCode.Conflict, "registration.not_active"));
            Assert.Equal(cancelled ? RegistrationStatus.Cancelled : RegistrationStatus.Declined, statuses[request.RegistrationId]);
        }
    }

    [Fact]
    public async Task Deleting_a_dog_never_leaves_an_accepted_registration_without_a_dog()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer, ("maxDogs", 50), ("access", "Approval"));
        var requests = await PendingRequestsAsync(walk.Id);

        var results = await RaceAsync(
            requests,
            r => r.Client.DeleteAsync($"/api/v1/dogs/{r.DogId}", Ct),
            r => AcceptAsync(organizer, walk.Id, r.RegistrationId));

        foreach (var (delete, accept) in results)
        {
            Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
            await AssertOneOfAsync(accept, (HttpStatusCode.OK, null), (HttpStatusCode.Conflict, "registration.not_active"));
        }

        Assert.Equal(0, await WithDbAsync(db => db.Registrations.CountAsync(
            r => r.Status == RegistrationStatus.Accepted || r.Status == RegistrationStatus.Pending, Ct)));
        Assert.Equal(0, (await GetWalkAsync(organizer, walk.Id)).AcceptedDogsCount);
    }

    [Fact]
    public async Task Deleting_a_dog_never_leaves_a_registration_created_at_the_same_time()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer, ("maxDogs", 50));
        var owners = new List<(HttpClient Client, Guid DogId)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _, dog) = await DogOwnerAsync($"user{i}");
            owners.Add((client, dog.Id));
        }

        await Task.WhenAll(owners.Select(o => o.Client.GetAsync($"/api/v1/walks/{walk.Id}", Ct)));
        var results = await RaceAsync(
            owners,
            o => RegisterAsync(o.Client, walk.Id, o.DogId),
            o => o.Client.DeleteAsync($"/api/v1/dogs/{o.DogId}", Ct));

        foreach (var (register, delete) in results)
        {
            Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
            await AssertOneOfAsync(register, (HttpStatusCode.Created, null), (HttpStatusCode.NotFound, "dog.not_found"));
        }

        Assert.Equal(0, await WithDbAsync(db => db.Registrations.CountAsync(
            r => r.Status == RegistrationStatus.Accepted || r.Status == RegistrationStatus.Pending, Ct)));
    }

    [Fact]
    public async Task Lowering_the_capacity_while_dogs_register_never_overbooks()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer, ("maxDogs", 20));
        var owners = new List<(HttpClient Client, Guid DogId)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _, dog) = await DogOwnerAsync($"user{i}");
            owners.Add((client, dog.Id));
        }

        await organizer.GetAsync($"/api/v1/walks/{walk.Id}", Ct);
        using var start = new SemaphoreSlim(0);
        var registrations = owners.Select(async o =>
        {
            await start.WaitAsync(Ct);
            return await RegisterAsync(o.Client, walk.Id, o.DogId);
        }).ToList();
        var lowerings = Enumerable.Range(0, 3).Select(async _ =>
        {
            await start.WaitAsync(Ct);
            return await organizer.PatchAsJsonAsync($"/api/v1/walks/{walk.Id}", new { maxDogs = 4 }, Ct);
        }).ToList();
        start.Release(owners.Count + lowerings.Count);
        var registered = await Task.WhenAll(registrations);
        var lowered = await Task.WhenAll(lowerings);

        foreach (var response in registered)
        {
            await AssertOneOfAsync(response, (HttpStatusCode.Created, null), (HttpStatusCode.Conflict, "walk.full"));
        }

        foreach (var response in lowered)
        {
            await AssertOneOfAsync(response, (HttpStatusCode.OK, null), (HttpStatusCode.Conflict, "walk.capacity_below_registered"));
        }

        var detail = await GetWalkAsync(organizer, walk.Id);
        Assert.True(detail.AcceptedDogsCount <= detail.MaxDogs, $"{detail.AcceptedDogsCount} accepted for {detail.MaxDogs} places");
        Assert.Equal(lowered.Any(r => r.StatusCode == HttpStatusCode.OK) ? 4 : 20, detail.MaxDogs);
    }

    [Fact]
    public async Task Accepting_a_membership_request_withdrawn_at_the_same_time_answers_cleanly()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var requests = new List<(HttpClient Client, Guid MembershipId)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _) = await SignedInAsync($"user{i}", $"User {i}");
            requests.Add((client, (await RequestMembershipOkAsync(client, organization.Id)).Id));
        }

        var results = await RaceAsync(
            requests,
            r => DeleteMembershipAsync(r.Client, organization.Id, r.MembershipId),
            r => AcceptMembershipAsync(owner, organization.Id, r.MembershipId));

        foreach (var (withdraw, accept) in results)
        {
            Assert.Equal(HttpStatusCode.NoContent, withdraw.StatusCode);
            await AssertOneOfAsync(accept, (HttpStatusCode.OK, null), (HttpStatusCode.NotFound, "membership.not_found"));
        }

        Assert.Equal(1, await WithDbAsync(db => db.Memberships.CountAsync(Ct)));
    }

    [Fact]
    public async Task Removing_a_member_who_leaves_at_the_same_time_answers_cleanly()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var members = new List<(HttpClient Client, Guid MembershipId)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _) = await SignedInAsync($"user{i}", $"User {i}");
            members.Add((client, (await AddMemberAsync(owner, organization.Id, client)).Id));
        }

        var results = await RaceAsync(
            members,
            m => DeleteMembershipAsync(m.Client, organization.Id, m.MembershipId),
            m => DeleteMembershipAsync(owner, organization.Id, m.MembershipId));

        foreach (var (leave, remove) in results)
        {
            Assert.Equal(1, new[] { leave, remove }.Count(r => r.StatusCode == HttpStatusCode.NoContent));
            await AssertOneOfAsync(leave.StatusCode == HttpStatusCode.NoContent ? remove : leave, (HttpStatusCode.NotFound, "membership.not_found"));
        }

        Assert.Equal(1, await WithDbAsync(db => db.Memberships.CountAsync(Ct)));
    }

    [Fact]
    public async Task Promoting_a_member_who_leaves_at_the_same_time_answers_cleanly()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var members = new List<(HttpClient Client, Guid MembershipId)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _) = await SignedInAsync($"user{i}", $"User {i}");
            members.Add((client, (await AddMemberAsync(owner, organization.Id, client)).Id));
        }

        var results = await RaceAsync(
            members,
            m => DeleteMembershipAsync(m.Client, organization.Id, m.MembershipId),
            m => SetRoleAsync(owner, organization.Id, m.MembershipId, "Educator"));

        foreach (var (leave, promote) in results)
        {
            Assert.Equal(HttpStatusCode.NoContent, leave.StatusCode);
            await AssertOneOfAsync(promote, (HttpStatusCode.OK, null), (HttpStatusCode.NotFound, "membership.not_found"));
        }
    }

    /// <summary>
    /// V2 spec §4.14 (ADR 0078): whichever comes first, a name nobody read never ends up approved. The rename wins and the
    /// approval is refused, or the approval wins and the rename is refused.
    /// </summary>
    [Fact]
    public async Task A_rename_racing_an_approval_never_gets_an_unread_name_approved()
    {
        var (admin, _) = await AdminAsync();
        var organizations = new List<(HttpClient Owner, OrganizationDetailResponse Read)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (owner, _) = await SignedInAsync($"owner{i}", $"Owner {i}");
            organizations.Add((owner, await CreateOrganizationOkAsync(owner, $"Club {i}")));
        }

        var results = await RaceAsync(
            organizations,
            o => UpdateOrganizationAsync(o.Owner, o.Read.Id, new { name = "Grande pension connue", kind = "Kennel" }),
            o => ApproveOrganizationAsync(admin, o.Read.Id, o.Read.Name, o.Read.Kind.ToString()));

        var stored = await WithDbAsync(db => db.Organizations.AsNoTracking().ToDictionaryAsync(o => o.Id, Ct));
        foreach (var ((rename, approve), (_, read)) in results.Zip(organizations))
        {
            var organization = stored[read.Id];
            if (approve.StatusCode == HttpStatusCode.OK)
            {
                await AssertOneOfAsync(rename, (HttpStatusCode.Conflict, "organization.review_required"));
                Assert.Equal((read.Name, read.Kind, OrganizationStatus.Approved), (organization.Name, organization.Kind, organization.Status));
                Assert.NotNull(organization.ApprovedAt);
            }
            else
            {
                await AssertOneOfAsync(approve, (HttpStatusCode.Conflict, "organization.changed_since_review"));
                Assert.Equal(HttpStatusCode.OK, rename.StatusCode);
                Assert.Equal(
                    ("Grande pension connue", OrganizationKind.Kennel, OrganizationStatus.Pending),
                    (organization.Name, organization.Kind, organization.Status));
                Assert.Null(organization.ApprovedAt);
            }
        }
    }

    /// <summary>V2 spec §4.14 (ADR 0078): one change request waits at a time, even when two are sent together.</summary>
    [Fact]
    public async Task Of_two_change_requests_filed_together_exactly_one_waits()
    {
        var organizations = await ApprovedOrganizationsAsync();

        var results = await RaceAsync(
            organizations,
            o => FileChangeAsync(o.Owner, o.Id, new { name = "Amicale canine du lac" }),
            o => FileChangeAsync(o.Owner, o.Id, new { kind = "Kennel" }));

        foreach (var (first, second) in results)
        {
            Assert.Single([first, second], r => r.StatusCode == HttpStatusCode.Created);
            await AssertOneOfAsync(
                first.StatusCode == HttpStatusCode.Created ? second : first, (HttpStatusCode.Conflict, "organization_change.already_pending"));
        }

        var stored = await WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().ToListAsync(Ct));
        Assert.Equal(organizations.Select(o => o.Id).Order(), stored.Select(r => r.OrganizationId).Order());
        Assert.All(stored, r => Assert.Equal(OrganizationChangeRequestStatus.Pending, r.Status));
    }

    /// <summary>
    /// V2 spec §4.14, §4.16 (ADR 0078): the filing ran first and the closing cancels it, or the account is gone and nothing
    /// is filed. Neither deadlocks, and no request is left waiting on a closed organisation.
    /// </summary>
    [Fact]
    public async Task A_change_request_filed_while_the_owner_deletes_their_account_never_keeps_waiting()
    {
        var organizations = await ApprovedOrganizationsAsync();

        var results = await RaceAsync(
            organizations,
            o => FileChangeAsync(o.Owner, o.Id, new { name = "Amicale canine du lac" }),
            o => o.Owner.DeleteAsync("/api/v1/me", Ct));

        var stored = await WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().ToDictionaryAsync(r => r.OrganizationId, Ct));
        foreach (var ((file, delete), (_, id)) in results.Zip(organizations))
        {
            Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
            if (file.StatusCode == HttpStatusCode.Created)
            {
                Assert.Equal((OrganizationChangeRequestStatus.Cancelled, null), (stored[id].Status, stored[id].RequestedById));
            }
            else
            {
                Assert.True(file.StatusCode == HttpStatusCode.Unauthorized, await file.Content.ReadAsStringAsync(Ct));
                Assert.False(stored.ContainsKey(id));
            }
        }

        Assert.Equal(Pairs, await WithDbAsync(db => db.Organizations.CountAsync(o => o.Status == OrganizationStatus.Closed, Ct)));
    }

    /// <summary>
    /// V2 spec §4.14 (ADR 0078): an acceptance and a withdrawal of the approval both go through, in either order: the name
    /// applies and the organisation is not approved again.
    /// </summary>
    [Fact]
    public async Task An_acceptance_racing_a_withdrawal_of_the_approval_never_approves_again()
    {
        var organizations = await WithRequestsAsync();
        var (admin, _) = await AdminAsync();
        var (other, _) = await AdminAsync("second-admin");

        var results = await RaceAsync(organizations, o => AcceptChangeAsync(admin, o.RequestId), o => RejectOrganizationAsync(other, o.Id, "Approved"));

        Assert.All(results, r => Assert.Equal((HttpStatusCode.OK, HttpStatusCode.OK), (r.First.StatusCode, r.Second.StatusCode)));
        Assert.All(await WithDbAsync(db => db.Organizations.AsNoTracking().ToListAsync(Ct)), o =>
        {
            Assert.Equal((OrganizationStatus.Rejected, "Amicale canine du lac", Reason), (o.Status, o.Name, o.RejectionReason));
            Assert.NotNull(o.ApprovedAt);
        });
        Assert.All(
            await WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().ToListAsync(Ct)),
            r => Assert.Equal(OrganizationChangeRequestStatus.Accepted, r.Status));
    }

    /// <summary>
    /// V2 spec §4.14 (ADR 0078): same rule for an organisation sent again after a withdrawal, whose request still waits: the
    /// name applies, and the new refusal stays with its own reason.
    /// </summary>
    [Fact]
    public async Task An_acceptance_racing_a_refusal_of_an_organisation_sent_again_never_undoes_it()
    {
        var organizations = await WithRequestsAsync();
        var (admin, _) = await AdminAsync();
        var (other, _) = await AdminAsync("second-admin");
        foreach (var (owner, id, _) in organizations)
        {
            await RejectAsync(admin, id);
            await ResubmitOkAsync(owner, id);
        }

        var results = await RaceAsync(
            organizations, o => AcceptChangeAsync(admin, o.RequestId), o => RejectOrganizationAsync(other, o.Id, "Pending", "Second motif."));

        Assert.All(results, r => Assert.Equal((HttpStatusCode.OK, HttpStatusCode.OK), (r.First.StatusCode, r.Second.StatusCode)));
        Assert.All(await WithDbAsync(db => db.Organizations.AsNoTracking().ToListAsync(Ct)), o =>
        {
            Assert.Equal((OrganizationStatus.Rejected, "Amicale canine du lac", "Second motif."), (o.Status, o.Name, o.RejectionReason));
            Assert.True(o.RejectedAt > o.ResubmittedAt);
        });
        Assert.All(
            await WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().ToListAsync(Ct)),
            r => Assert.Equal(OrganizationChangeRequestStatus.Accepted, r.Status));
    }

    /// <summary>V2 spec §4.14 (ADR 0078): the owner took the request back, or its name applies; never both.</summary>
    [Fact]
    public async Task An_acceptance_racing_the_withdrawal_of_the_request_has_one_winner()
    {
        var organizations = await WithRequestsAsync();
        var (admin, _) = await AdminAsync();

        var results = await RaceAsync(organizations, o => AcceptChangeAsync(admin, o.RequestId), o => WithdrawChangeAsync(o.Owner, o.Id, o.RequestId));

        foreach (var ((accept, withdraw), (_, id, requestId)) in results.Zip(organizations))
        {
            var (name, status) = await StoredChangeAsync(id, requestId);
            if (accept.StatusCode == HttpStatusCode.OK)
            {
                await AssertOneOfAsync(withdraw, (HttpStatusCode.Conflict, "organization_change.not_pending"));
                Assert.Equal(("Amicale canine du lac", OrganizationChangeRequestStatus.Accepted), (name, status));
            }
            else
            {
                await AssertOneOfAsync(accept, (HttpStatusCode.Conflict, "organization_change.not_pending"));
                Assert.Equal(HttpStatusCode.NoContent, withdraw.StatusCode);
                Assert.NotEqual("Amicale canine du lac", name);
                Assert.Equal(OrganizationChangeRequestStatus.Withdrawn, status);
            }
        }
    }

    /// <summary>
    /// V2 spec §4.14, §4.16 (ADR 0078): the acceptance ran first and the organisation closes under its new name, or the closing
    /// cancelled the request and nothing applies. Neither deadlocks.
    /// </summary>
    [Fact]
    public async Task An_acceptance_racing_the_deletion_of_the_owners_account_answers_cleanly()
    {
        var organizations = await WithRequestsAsync();
        var (admin, _) = await AdminAsync();

        var results = await RaceAsync(organizations, o => AcceptChangeAsync(admin, o.RequestId), o => o.Owner.DeleteAsync("/api/v1/me", Ct));

        foreach (var ((accept, delete), (_, id, requestId)) in results.Zip(organizations))
        {
            Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
            await AssertOneOfAsync(accept, (HttpStatusCode.OK, null), (HttpStatusCode.Conflict, "organization_change.not_pending"));
            var (name, status) = await StoredChangeAsync(id, requestId);
            var accepted = accept.StatusCode == HttpStatusCode.OK;
            Assert.Equal(accepted ? OrganizationChangeRequestStatus.Accepted : OrganizationChangeRequestStatus.Cancelled, status);
            Assert.Equal(accepted, name == "Amicale canine du lac");
        }

        Assert.Equal(Pairs, await WithDbAsync(db => db.Organizations.CountAsync(o => o.Status == OrganizationStatus.Closed && o.ClosedAt != null, Ct)));
    }

    /// <summary>V2 spec §4.14 (ADR 0078): of two administrators who answer at once, one decides and the owner is told once.</summary>
    [Fact]
    public async Task Of_two_administrators_who_answer_at_once_one_decides()
    {
        var organizations = await WithRequestsAsync();
        foreach (var (owner, id, _) in organizations)
        {
            await RegisterDeviceAsync(owner, id.ToString("N"));
        }

        var (admin, adminSession) = await AdminAsync();
        var (other, otherSession) = await AdminAsync("second-admin");
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        var results = await RaceAsync(organizations, o => AcceptChangeAsync(admin, o.RequestId), o => DeclineChangeAsync(other, o.RequestId));

        foreach (var ((accept, decline), (_, id, requestId)) in results.Zip(organizations))
        {
            var accepted = accept.StatusCode == HttpStatusCode.OK;
            Assert.Equal(HttpStatusCode.OK, (accepted ? accept : decline).StatusCode);
            await AssertOneOfAsync(accepted ? decline : accept, (HttpStatusCode.Conflict, "organization_change.not_pending"));
            var stored = await WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().SingleAsync(r => r.Id == requestId, Ct));
            Assert.Equal(
                accepted
                    ? (OrganizationChangeRequestStatus.Accepted, adminSession.User.Id, null)
                    : (OrganizationChangeRequestStatus.Declined, (Guid?)otherSession.User.Id, Reason),
                (stored.Status, stored.DecidedById, stored.DecisionReason));
            Assert.Equal(accepted, (await StoredChangeAsync(id, requestId)).Name == "Amicale canine du lac");
        }

        Assert.Equal(Pairs, (await SentPushesAsync()).Count);
    }

    /// <summary>V2 spec §4.14: the first reason stays, and the owner is told once, with that one.</summary>
    [Fact]
    public async Task Of_two_refusals_sent_at_once_the_first_reason_stays_and_is_the_one_sent()
    {
        var organizations = await ApprovedOrganizationsAsync();
        foreach (var (owner, id) in organizations)
        {
            await RegisterDeviceAsync(owner, id.ToString("N"));
        }

        var (admin, _) = await AdminAsync();
        var (other, _) = await AdminAsync("second-admin");
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        var results = await RaceAsync(
            organizations,
            o => RejectOrganizationAsync(admin, o.Id, "Approved", "Premier motif."),
            o => RejectOrganizationAsync(other, o.Id, "Approved", "Second motif."));

        Assert.All(results, r => Assert.Equal((HttpStatusCode.OK, HttpStatusCode.OK), (r.First.StatusCode, r.Second.StatusCode)));
        var reasons = await WithDbAsync(db => db.Organizations.AsNoTracking().ToDictionaryAsync(o => o.Id.ToString(), o => o.RejectionReason!, Ct));
        var pushes = await SentPushesAsync();
        Assert.Equal(reasons.Keys.Order(), pushes.Select(p => p.Data["organizationId"]).Order());
        Assert.All(pushes, p => Assert.EndsWith($"Motif : {reasons[p.Data["organizationId"]]}", p.Body, StringComparison.Ordinal));
    }

    /// <summary>
    /// V2 spec §4.14 (ADR 0078): a refusal sent for a waiting organisation never withdraws the approval given at the same
    /// time. The approval first: the refusal gets 409. The refusal first: a refused organisation can be approved, so the
    /// approval applies after it. Either way it ends approved, and nobody reads that an approval was withdrawn.
    /// </summary>
    [Fact]
    public async Task A_refusal_racing_an_approval_never_withdraws_it()
    {
        var organizations = new List<(HttpClient Owner, OrganizationDetailResponse Read)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (owner, _) = await SignedInAsync($"owner{i}", $"Owner {i}");
            var read = await CreateOrganizationOkAsync(owner, $"Club {i}");
            await RegisterDeviceAsync(owner, read.Id.ToString("N"));
            organizations.Add((owner, read));
        }

        var (admin, _) = await AdminAsync();
        var (other, _) = await AdminAsync("second-admin");
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        var results = await RaceAsync(
            organizations,
            o => ApproveOrganizationAsync(admin, o.Read.Id, o.Read.Name, o.Read.Kind.ToString()),
            o => RejectOrganizationAsync(other, o.Read.Id, "Pending"));

        var stored = await WithDbAsync(db => db.Organizations.AsNoTracking().ToDictionaryAsync(o => o.Id, Ct));
        var pushes = await SentPushesAsync();
        foreach (var ((approve, reject), (_, read)) in results.Zip(organizations))
        {
            Assert.Equal(HttpStatusCode.OK, approve.StatusCode);
            await AssertOneOfAsync(reject, (HttpStatusCode.OK, null), (HttpStatusCode.Conflict, "organization.decided_meanwhile"));
            var organization = stored[read.Id];
            Assert.Equal((OrganizationStatus.Approved, null, null), (organization.Status, organization.RejectedAt, organization.RejectionReason));
            Assert.NotNull(organization.ApprovedAt);
            string[] told = reject.StatusCode == HttpStatusCode.OK ? ["Organisation refusée", "Organisation validée"] : ["Organisation validée"];
            Assert.Equal(told, pushes.Where(p => p.Data["organizationId"] == read.Id.ToString()).Select(p => p.Title).Order(StringComparer.Ordinal));
        }
    }

    /// <summary>V2 spec §4.14: asking again and creating share the limit of three organisations that wait.</summary>
    [Fact]
    public async Task Asking_again_while_creating_never_exceeds_the_organisations_that_may_wait()
    {
        var (admin, _) = await AdminAsync();
        var organizations = new List<(HttpClient Owner, Guid Refused)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (owner, _) = await SignedInAsync($"owner{i}", $"Owner {i}");
            var refused = await CreateOrganizationOkAsync(owner, "Refusée");
            await RejectAsync(admin, refused.Id);
            await CreateOrganizationOkAsync(owner, "Club 1");
            await CreateOrganizationOkAsync(owner, "Club 2");
            organizations.Add((owner, refused.Id));
        }

        var results = await RaceAsync(
            organizations, o => ResubmitAsync(o.Owner, o.Refused), o => CreateOrganizationAsync(o.Owner, new { name = "Club 3", kind = "Club" }));

        foreach (var (resubmit, create) in results)
        {
            Assert.Single([resubmit, create], r => r.IsSuccessStatusCode);
            await AssertOneOfAsync(resubmit.IsSuccessStatusCode ? create : resubmit, (HttpStatusCode.Conflict, "organization.too_many_pending"));
        }

        Assert.Equal(3 * Pairs, await WithDbAsync(db => db.Organizations.CountAsync(o => o.Status == OrganizationStatus.Pending, Ct)));
    }

    /// <summary>Approved organisations, each with its own owner and a waiting request for the name « Amicale canine du lac ».</summary>
    private async Task<List<(HttpClient Owner, Guid Id, Guid RequestId)>> WithRequestsAsync()
    {
        var organizations = new List<(HttpClient, Guid, Guid)>();
        foreach (var (owner, id) in await ApprovedOrganizationsAsync())
        {
            organizations.Add((owner, id, (await FileChangeOkAsync(owner, id, new { name = "Amicale canine du lac" })).Id));
        }

        return organizations;
    }

    private Task<(string Name, OrganizationChangeRequestStatus Status)> StoredChangeAsync(Guid id, Guid requestId) => WithDbAsync(async db => (
        await db.Organizations.Where(o => o.Id == id).Select(o => o.Name).SingleAsync(Ct),
        await db.OrganizationChangeRequests.Where(r => r.Id == requestId).Select(r => r.Status).SingleAsync(Ct)));

    /// <summary>Approved organisations, each with its own owner.</summary>
    private async Task<List<(HttpClient Owner, Guid Id)>> ApprovedOrganizationsAsync()
    {
        var organizations = new List<(HttpClient, Guid)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (owner, _) = await SignedInAsync($"owner{i}", $"Owner {i}");
            organizations.Add((owner, (await ApprovedOrganizationAsync(owner, $"Club {i}")).Id));
        }

        return organizations;
    }

    [Fact]
    public async Task A_member_who_leaves_while_registering_keeps_no_active_registration()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var walk = await CreateWalkAsync(owner, ("organizationId", organization.Id), ("maxDogs", 50));
        var members = new List<(HttpClient Client, Guid DogId, Guid MembershipId)>();
        for (var i = 0; i < Pairs; i++)
        {
            var (client, _, dog) = await DogOwnerAsync($"user{i}");
            members.Add((client, dog.Id, (await AddMemberAsync(owner, organization.Id, client)).Id));
        }

        await Task.WhenAll(members.Select(m => m.Client.GetAsync($"/api/v1/walks/{walk.Id}", Ct)));
        var results = await RaceAsync(
            members,
            m => RegisterAsync(m.Client, walk.Id, m.DogId),
            m => DeleteMembershipAsync(m.Client, organization.Id, m.MembershipId));

        foreach (var (register, leave) in results)
        {
            Assert.Equal(HttpStatusCode.NoContent, leave.StatusCode);
            await AssertOneOfAsync(register, (HttpStatusCode.Created, null), (HttpStatusCode.Forbidden, "walk.members_only"));
        }

        Assert.Equal(0, await WithDbAsync(db => db.Registrations.CountAsync(
            r => r.Status == RegistrationStatus.Accepted || r.Status == RegistrationStatus.Pending, Ct)));
        Assert.Equal(MembershipRole.Owner, await WithDbAsync(db => db.Memberships.Select(m => m.Role).SingleAsync(Ct)));
    }
}
