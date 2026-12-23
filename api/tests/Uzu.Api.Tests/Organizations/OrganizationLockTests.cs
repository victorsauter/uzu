using Uzu.Api.Features.Organizations;

namespace Uzu.Api.Tests.Organizations;

/// <summary>The lock of the name and kind on the entity alone, without a database (V2 spec §4.14, ADR 0078).</summary>
public sealed class OrganizationLockTests
{
    private static readonly DateTimeOffset CreatedAt = new(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset ApprovedAt = CreatedAt.AddDays(2);

    private static Organization Create(OrganizationStatus status, bool dated) => new()
    {
        Name = "Club canin du lac",
        Kind = OrganizationKind.Club,
        Status = status,
        CreatedAt = CreatedAt,
        ApprovedAt = dated ? ApprovedAt : null,
    };

    [Theory]
    [InlineData(OrganizationStatus.Pending, false, false)]
    [InlineData(OrganizationStatus.Rejected, false, false)]
    [InlineData(OrganizationStatus.Approved, false, true)]
    [InlineData(OrganizationStatus.Approved, true, true)]
    [InlineData(OrganizationStatus.Rejected, true, true)]
    [InlineData(OrganizationStatus.Pending, true, true)]
    public void The_name_and_kind_are_locked_once_approved_or_while_the_status_says_so(OrganizationStatus status, bool dated, bool locked) =>
        Assert.Equal(locked, Create(status, dated).IsNameAndKindLocked);

    [Fact]
    public void Only_an_approved_organisation_without_a_date_receives_its_creation_date()
    {
        Assert.Equal(CreatedAt, Dated(OrganizationStatus.Approved, dated: false));
        Assert.Equal(ApprovedAt, Dated(OrganizationStatus.Approved, dated: true));
        Assert.Null(Dated(OrganizationStatus.Pending, dated: false));
        Assert.Null(Dated(OrganizationStatus.Rejected, dated: false));

        static DateTimeOffset? Dated(OrganizationStatus status, bool dated)
        {
            var organization = Create(status, dated);
            organization.DateUndatedApproval();
            return organization.ApprovedAt;
        }
    }
}
