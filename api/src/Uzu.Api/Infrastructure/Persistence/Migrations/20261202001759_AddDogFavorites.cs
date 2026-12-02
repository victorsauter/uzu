using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDogFavorites : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "favorite_terrain",
                table: "dogs",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "favorite_toy",
                table: "dogs",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "favorite_treat",
                table: "dogs",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "legal_category",
                table: "dogs",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                // Existing dogs have no legal category (spec §3.1).
                defaultValue: "None");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "favorite_terrain",
                table: "dogs");

            migrationBuilder.DropColumn(
                name: "favorite_toy",
                table: "dogs");

            migrationBuilder.DropColumn(
                name: "favorite_treat",
                table: "dogs");

            migrationBuilder.DropColumn(
                name: "legal_category",
                table: "dogs");
        }
    }
}
