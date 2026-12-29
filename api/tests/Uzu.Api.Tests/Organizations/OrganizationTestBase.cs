using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Walks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Uzu.Api.Tests.Organizations;

/// <summary>Helpers shared by the organisation, membership and professional walk tests.</summary>
public abstract class OrganizationTestBase(ApiFixture fixture) : WalkTestBase(fixture)
{
    protected static Task<HttpResponseMessage> CreateOrganizationAsync(HttpClient client, object body) =>
        client.PostAsJsonAsync("/api/v1/organizations", body, Ct);

    /// <summary>Creates a <c>Pending</c> organisation owned by the client's user.</summary>
    protected static async Task<OrganizationDetailResponse> CreateOrganizationOkAsync(
        HttpClient client, string name = "Club canin du lac", string? city = "Annecy", string? description = "Éducation positive.", string kind = "Club")
    {
        var response = await CreateOrganizationAsync(client, new { name, city, description, kind });
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!;
    }

    /// <summary>An administrator reads the page of the organisation, then approves what they read.</summary>
    protected async Task ApproveAsync(Guid organizationId)
    {
        var (admin, _) = await AdminAsync();
        var read = await GetOrganizationAsync(admin, organizationId);
        var response = await ApproveOrganizationAsync(admin, organizationId, read.Name, read.Kind.ToString());
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    /// <summary>Creates and approves an organisation owned by the client's user.</summary>
    protected async Task<OrganizationDetailResponse> ApprovedOrganizationAsync(HttpClient owner, string name = "Club canin du lac", string? city = "Annecy")
    {
        var organization = await CreateOrganizationOkAsync(owner, name, city);
        await ApproveAsync(organization.Id);
        await WaitForNotificationsAsync();
        return organization;
    }

    protected static async Task<OrganizationDetailResponse> GetOrganizationAsync(HttpClient client, Guid id) =>
        (await client.GetFromJsonAsync<OrganizationDetailResponse>($"/api/v1/organizations/{id}", Json, Ct))!;

    protected static Task<HttpResponseMessage> UpdateOrganizationAsync(HttpClient client, Guid organizationId, object body) =>
        client.PatchAsJsonAsync($"/api/v1/organizations/{organizationId}", body, Ct);

    protected const string Reason = "Ajoute une adresse et un numéro de téléphone.";

    /// <param name="expectedStatus">What the administrator read: <c>Pending</c> to refuse, <c>Approved</c> to withdraw the approval.</param>
    protected static Task<HttpResponseMessage> RejectOrganizationAsync(
        HttpClient admin, Guid organizationId, string expectedStatus, string reason = Reason) =>
        admin.PostAsJsonAsync($"/api/v1/admin/organizations/{organizationId}/reject", new { reason, expectedStatus }, Ct);

    /// <summary>
    /// An administrator reads an organisation, then refuses it or withdraws its approval. One already rejected: the refusal
    /// is repeated.
    /// </summary>
    protected static async Task RejectAsync(HttpClient admin, Guid organizationId, string reason = Reason)
    {
        var read = await AdminReadAsync(admin, organizationId);
        var expectedStatus = read.Status == OrganizationStatus.Approved ? "Approved" : "Pending";
        var response = await RejectOrganizationAsync(admin, organizationId, expectedStatus, reason);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    protected static Task<HttpResponseMessage> ResubmitAsync(HttpClient client, Guid organizationId) =>
        client.PostAsync($"/api/v1/organizations/{organizationId}/resubmit", null, Ct);

    /// <summary>The owner asks for a new validation of a rejected organisation.</summary>
    protected static async Task<OrganizationDetailResponse> ResubmitOkAsync(HttpClient client, Guid organizationId)
    {
        var response = await ResubmitAsync(client, organizationId);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> AcceptChangeAsync(HttpClient admin, Guid requestId) =>
        admin.PostAsync($"/api/v1/admin/organization-change-requests/{requestId}/accept", null, Ct);

    protected static Task<HttpResponseMessage> DeclineChangeAsync(HttpClient admin, Guid requestId, string reason = Reason) =>
        admin.PostAsJsonAsync($"/api/v1/admin/organization-change-requests/{requestId}/decline", new { reason }, Ct);

    /// <summary>The body of a decision on a change request, which must have succeeded.</summary>
    protected static async Task<AdminOrganizationChangeRequestResponse> DecidedAsync(HttpResponseMessage response)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<AdminOrganizationChangeRequestResponse>(Json, Ct))!;
    }

    protected static async Task<AdminOrganizationDetailResponse> AdminReadAsync(HttpClient admin, Guid organizationId) =>
        (await admin.GetFromJsonAsync<AdminOrganizationDetailResponse>($"/api/v1/admin/organizations/{organizationId}", Json, Ct))!;

    protected static Task<HttpResponseMessage> RequestMembershipAsync(HttpClient client, Guid organizationId) =>
        client.PostAsync($"/api/v1/organizations/{organizationId}/memberships", null, Ct);

    protected static async Task<MembershipResponse> RequestMembershipOkAsync(HttpClient client, Guid organizationId)
    {
        var response = await RequestMembershipAsync(client, organizationId);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MembershipResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> AcceptMembershipAsync(HttpClient client, Guid organizationId, Guid membershipId) =>
        client.PostAsync($"/api/v1/organizations/{organizationId}/memberships/{membershipId}/accept", null, Ct);

    protected static Task<HttpResponseMessage> DeclineMembershipAsync(HttpClient client, Guid organizationId, Guid membershipId) =>
        client.PostAsync($"/api/v1/organizations/{organizationId}/memberships/{membershipId}/decline", null, Ct);

    protected static Task<HttpResponseMessage> SetRoleAsync(HttpClient client, Guid organizationId, Guid membershipId, string role) =>
        client.PatchAsJsonAsync($"/api/v1/organizations/{organizationId}/memberships/{membershipId}", new { role }, Ct);

    protected static Task<HttpResponseMessage> DeleteMembershipAsync(HttpClient client, Guid organizationId, Guid membershipId) =>
        client.DeleteAsync($"/api/v1/organizations/{organizationId}/memberships/{membershipId}", Ct);

    /// <summary><paramref name="member"/> asks to join and <paramref name="manager"/> accepts; returns the membership.</summary>
    protected static async Task<MembershipResponse> AddMemberAsync(HttpClient manager, Guid organizationId, HttpClient member)
    {
        var request = await RequestMembershipOkAsync(member, organizationId);
        var response = await AcceptMembershipAsync(manager, organizationId, request.Id);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MembershipResponse>(Json, Ct))!;
    }

    /// <summary>Adds <paramref name="educator"/> as an accepted member, then the owner makes them an educator.</summary>
    protected static async Task<MembershipResponse> AddEducatorAsync(HttpClient owner, Guid organizationId, HttpClient educator)
    {
        var membership = await AddMemberAsync(owner, organizationId, educator);
        var response = await SetRoleAsync(owner, organizationId, membership.Id, "Educator");
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MembershipResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> FileChangeAsync(HttpClient client, Guid organizationId, object body) =>
        client.PostAsJsonAsync($"/api/v1/organizations/{organizationId}/change-requests", body, Ct);

    /// <summary>Files a request to change the name or kind of an organisation (V2 spec §4.14).</summary>
    protected static async Task<OrganizationChangeRequestResponse> FileChangeOkAsync(HttpClient client, Guid organizationId, object body)
    {
        var response = await FileChangeAsync(client, organizationId, body);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<OrganizationChangeRequestResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> WithdrawChangeAsync(HttpClient client, Guid organizationId, Guid requestId) =>
        client.DeleteAsync($"/api/v1/organizations/{organizationId}/change-requests/{requestId}", Ct);

    /// <summary>
    /// Runs <paramref name="write"/> while another transaction has made <paramref name="change"/> to the organisation (and
    /// <paramref name="alsoChange"/>) and not committed it yet: the write waits for the row, then the change commits.
    /// </summary>
    protected async Task<HttpResponseMessage> WhileTheRowIsHeldAsync(
        Guid id, Action<Organization> change, Func<Task<HttpResponseMessage>> write, Func<UzuDbContext, Task>? alsoChange = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        change(await db.Organizations.SingleAsync(o => o.Id == id, Ct));
        await db.SaveChangesAsync(Ct);
        if (alsoChange is not null)
        {
            await alsoChange(db);
        }

        var pending = write();
        await WaitForLockWaitAsync("organizations");
        await transaction.CommitAsync(Ct);
        return await pending;
    }
}
