using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrganizationDecisionDates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "closed_at",
                table: "organizations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "last_approved_at",
                table: "organizations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "rejected_at",
                table: "organizations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "rejection_reason",
                table: "organizations",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "resubmitted_at",
                table: "organizations",
                type: "timestamp with time zone",
                nullable: true);

            // Existing organisations, whatever their status (V2 spec §3.1): the first approval is the only one known, so it is
            // the last one too, except where the creation date stands for it (AddOrganizationApprovedAt): that date is then not
            // known, and must not be shown as one. When they were rejected or closed is not known either.
            migrationBuilder.Sql(
                """
                UPDATE organizations
                SET last_approved_at = approved_at
                WHERE approved_at <> created_at;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "closed_at",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "last_approved_at",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "rejected_at",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "rejection_reason",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "resubmitted_at",
                table: "organizations");
        }
    }
}
