using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NetTopologySuite.Geometries;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrganizationShowcase : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_photos_created_at_drafts",
                table: "photos");

            migrationBuilder.AddColumn<Guid>(
                name: "organization_id",
                table: "photos",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "address_label",
                table: "organizations",
                type: "character varying(160)",
                maxLength: 160,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "kind",
                table: "organizations",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "Club");

            // Existing organisations become clubs (spec §3.1); a new one must state its kind, so the column keeps no default.
            migrationBuilder.Sql("ALTER TABLE organizations ALTER COLUMN kind DROP DEFAULT;");

            migrationBuilder.AddColumn<Point>(
                name: "location",
                table: "organizations",
                type: "geography(Point, 4326)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "phone",
                table: "organizations",
                type: "character varying(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "public_email",
                table: "organizations",
                type: "character varying(320)",
                maxLength: 320,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "website",
                table: "organizations",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_photos_created_at_drafts",
                table: "photos",
                column: "created_at",
                filter: "souvenir_id IS NULL AND organization_id IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_photos_organization_id_position",
                table: "photos",
                columns: new[] { "organization_id", "position" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_photos_single_attachment",
                table: "photos",
                sql: "souvenir_id IS NULL OR organization_id IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_organizations_location",
                table: "organizations",
                column: "location")
                .Annotation("Npgsql:IndexMethod", "gist");

            migrationBuilder.AddForeignKey(
                name: "fk_photos_organizations_organization_id",
                table: "photos",
                column: "organization_id",
                principalTable: "organizations",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The photos of organisation pages lose their attachment and become drafts: the draft purge then erases their
            // rows and files, as they are older than the draft lifetime.
            migrationBuilder.DropForeignKey(
                name: "fk_photos_organizations_organization_id",
                table: "photos");

            migrationBuilder.DropIndex(
                name: "ix_photos_created_at_drafts",
                table: "photos");

            migrationBuilder.DropIndex(
                name: "ix_photos_organization_id_position",
                table: "photos");

            migrationBuilder.DropCheckConstraint(
                name: "ck_photos_single_attachment",
                table: "photos");

            migrationBuilder.DropIndex(
                name: "ix_organizations_location",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "organization_id",
                table: "photos");

            migrationBuilder.DropColumn(
                name: "address_label",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "kind",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "location",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "phone",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "public_email",
                table: "organizations");

            migrationBuilder.DropColumn(
                name: "website",
                table: "organizations");

            migrationBuilder.CreateIndex(
                name: "ix_photos_created_at_drafts",
                table: "photos",
                column: "created_at",
                filter: "souvenir_id IS NULL");
        }
    }
}
