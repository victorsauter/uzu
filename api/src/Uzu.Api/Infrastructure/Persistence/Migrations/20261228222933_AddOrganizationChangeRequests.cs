using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrganizationChangeRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "organization_change_requests",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    organization_id = table.Column<Guid>(type: "uuid", nullable: false),
                    previous_name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    previous_kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    requested_name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    requested_kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    decision_reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    requested_by_id = table.Column<Guid>(type: "uuid", nullable: true),
                    decided_by_id = table.Column<Guid>(type: "uuid", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    decided_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_organization_change_requests", x => x.id);
                    table.ForeignKey(
                        name: "fk_organization_change_requests_organizations_organization_id",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_organization_change_requests_users_decided_by_id",
                        column: x => x.decided_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_organization_change_requests_users_requested_by_id",
                        column: x => x.requested_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "ix_organization_change_requests_decided_by_id",
                table: "organization_change_requests",
                column: "decided_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_organization_change_requests_organization_id",
                table: "organization_change_requests",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "ix_organization_change_requests_organization_id_pending",
                table: "organization_change_requests",
                column: "organization_id",
                unique: true,
                filter: "status = 'Pending'");

            migrationBuilder.CreateIndex(
                name: "ix_organization_change_requests_requested_by_id",
                table: "organization_change_requests",
                column: "requested_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_organization_change_requests_status_created_at",
                table: "organization_change_requests",
                columns: new[] { "status", "created_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "organization_change_requests");
        }
    }
}
