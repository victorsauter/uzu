using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPhotoVariantsAndPlaceholders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "cover_placeholder",
                table: "users",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "cover_thumbnail_file_name",
                table: "users",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "photo_placeholder",
                table: "users",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "photo_thumbnail_file_name",
                table: "users",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "placeholder",
                table: "photos",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "small_thumbnail_file_name",
                table: "photos",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "photo_placeholder",
                table: "dogs",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "photo_thumbnail_file_name",
                table: "dogs",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "cover_placeholder",
                table: "users");

            migrationBuilder.DropColumn(
                name: "cover_thumbnail_file_name",
                table: "users");

            migrationBuilder.DropColumn(
                name: "photo_placeholder",
                table: "users");

            migrationBuilder.DropColumn(
                name: "photo_thumbnail_file_name",
                table: "users");

            migrationBuilder.DropColumn(
                name: "placeholder",
                table: "photos");

            migrationBuilder.DropColumn(
                name: "small_thumbnail_file_name",
                table: "photos");

            migrationBuilder.DropColumn(
                name: "photo_placeholder",
                table: "dogs");

            migrationBuilder.DropColumn(
                name: "photo_thumbnail_file_name",
                table: "dogs");
        }
    }
}
