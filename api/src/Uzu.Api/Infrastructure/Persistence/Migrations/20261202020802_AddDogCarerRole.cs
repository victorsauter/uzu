using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDogCarerRole : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Existing registrations were all made by an owner (V2 spec §3.1).
            migrationBuilder.AddColumn<string>(
                name: "brought_as",
                table: "registrations",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "Owner");

            // Existing preference rows get the default of the new preference: on (V2 spec §4.15).
            migrationBuilder.AddColumn<bool>(
                name: "care",
                table: "notification_preferences",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "is_primary",
                table: "dog_members",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // The oldest Owner link of each dog becomes its primary owner (V2 spec §3.1, ADR 0050): its creator, since
            // links were only ever added after the creator's.
            migrationBuilder.Sql(
                """
                UPDATE dog_members m
                SET is_primary = TRUE
                FROM (
                    SELECT DISTINCT ON (dog_id) dog_id, user_id
                    FROM dog_members
                    WHERE role = 'Owner'
                    ORDER BY dog_id, created_at, user_id
                ) oldest
                WHERE m.dog_id = oldest.dog_id AND m.user_id = oldest.user_id;
                """);

            migrationBuilder.CreateIndex(
                name: "ix_dog_members_dog_id_primary",
                table: "dog_members",
                column: "dog_id",
                unique: true,
                filter: "is_primary");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Back to owners only (ADR 0050, rollback): carer links and carer invitations go, owners stay equal.
            migrationBuilder.Sql("DELETE FROM dog_members WHERE role = 'Carer';");
            migrationBuilder.Sql("DELETE FROM dog_invitations WHERE role = 'Carer';");

            migrationBuilder.DropIndex(
                name: "ix_dog_members_dog_id_primary",
                table: "dog_members");

            migrationBuilder.DropColumn(
                name: "brought_as",
                table: "registrations");

            migrationBuilder.DropColumn(
                name: "care",
                table: "notification_preferences");

            migrationBuilder.DropColumn(
                name: "is_primary",
                table: "dog_members");
        }
    }
}
