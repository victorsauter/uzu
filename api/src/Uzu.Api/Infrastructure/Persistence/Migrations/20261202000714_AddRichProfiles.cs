using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRichProfiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "bio",
                table: "users",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(500)",
                oldMaxLength: 500);

            migrationBuilder.AddColumn<string[]>(
                name: "interest_tags",
                table: "users",
                type: "text[]",
                nullable: false,
                defaultValue: new string[0]);

            migrationBuilder.AddColumn<DateOnly>(
                name: "last_active_on",
                table: "users",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "show_last_active",
                table: "users",
                type: "boolean",
                nullable: false,
                // Existing members show « Actif récemment » too: true by default (spec §3.1).
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "carer_profiles",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    is_available = table.Column<bool>(type: "boolean", nullable: false),
                    show_on_map = table.Column<bool>(type: "boolean", nullable: false),
                    care_kinds = table.Column<string[]>(type: "text[]", nullable: false),
                    places = table.Column<string[]>(type: "text[]", nullable: false),
                    accepted_sizes = table.Column<string[]>(type: "text[]", nullable: false),
                    housing = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    has_enclosed_garden = table.Column<bool>(type: "boolean", nullable: false),
                    other_animals = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    usual_days = table.Column<string[]>(type: "text[]", nullable: false),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_carer_profiles", x => x.user_id);
                    table.ForeignKey(
                        name: "fk_carer_profiles_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "carer_profiles");

            migrationBuilder.DropColumn(
                name: "interest_tags",
                table: "users");

            migrationBuilder.DropColumn(
                name: "last_active_on",
                table: "users");

            migrationBuilder.DropColumn(
                name: "show_last_active",
                table: "users");

            // A bio written under the 1,000-character limit would not fit the old column: cut it to 500.
            migrationBuilder.Sql("UPDATE users SET bio = left(bio, 500) WHERE length(bio) > 500;");

            migrationBuilder.AlterColumn<string>(
                name: "bio",
                table: "users",
                type: "character varying(500)",
                maxLength: 500,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(1000)",
                oldMaxLength: 1000);
        }
    }
}
