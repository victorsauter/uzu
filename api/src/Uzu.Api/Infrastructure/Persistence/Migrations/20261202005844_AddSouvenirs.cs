using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NetTopologySuite.Geometries;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSouvenirs : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "souvenir_id",
                table: "photos",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "souvenirs",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    author_id = table.Column<Guid>(type: "uuid", nullable: false),
                    text = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    walk_id = table.Column<Guid>(type: "uuid", nullable: true),
                    show_in_feed = table.Column<bool>(type: "boolean", nullable: false),
                    audience = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    area = table.Column<Point>(type: "geography(Point, 4326)", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    edited_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    removed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    paw_notified_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_souvenirs", x => x.id);
                    table.ForeignKey(
                        name: "fk_souvenirs_users_author_id",
                        column: x => x.author_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_souvenirs_walks_walk_id",
                        column: x => x.walk_id,
                        principalTable: "walks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "souvenir_dogs",
                columns: table => new
                {
                    souvenir_id = table.Column<Guid>(type: "uuid", nullable: false),
                    dog_id = table.Column<Guid>(type: "uuid", nullable: false),
                    tagged_by_id = table.Column<Guid>(type: "uuid", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_souvenir_dogs", x => new { x.souvenir_id, x.dog_id });
                    table.ForeignKey(
                        name: "fk_souvenir_dogs_dogs_dog_id",
                        column: x => x.dog_id,
                        principalTable: "dogs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_souvenir_dogs_souvenirs_souvenir_id",
                        column: x => x.souvenir_id,
                        principalTable: "souvenirs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_souvenir_dogs_users_tagged_by_id",
                        column: x => x.tagged_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "ix_photos_created_at_drafts",
                table: "photos",
                column: "created_at",
                filter: "souvenir_id IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_photos_souvenir_id_position",
                table: "photos",
                columns: new[] { "souvenir_id", "position" });

            migrationBuilder.CreateIndex(
                name: "ix_souvenir_dogs_dog_id",
                table: "souvenir_dogs",
                column: "dog_id");

            migrationBuilder.CreateIndex(
                name: "ix_souvenir_dogs_tagged_by_id",
                table: "souvenir_dogs",
                column: "tagged_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_souvenirs_area",
                table: "souvenirs",
                column: "area")
                .Annotation("Npgsql:IndexMethod", "gist");

            migrationBuilder.CreateIndex(
                name: "ix_souvenirs_author_id_created_at",
                table: "souvenirs",
                columns: new[] { "author_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_souvenirs_created_at",
                table: "souvenirs",
                column: "created_at");

            migrationBuilder.CreateIndex(
                name: "ix_souvenirs_walk_id",
                table: "souvenirs",
                column: "walk_id");

            migrationBuilder.AddForeignKey(
                name: "fk_photos_souvenirs_souvenir_id",
                table: "photos",
                column: "souvenir_id",
                principalTable: "souvenirs",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The photos of souvenirs become drafts again (no attachment left): the draft purge then deletes them,
            // rows and files, as for any draft older than its lifetime. Nothing is erased here, so no file is orphaned.
            migrationBuilder.Sql("UPDATE photos SET position = 0 WHERE souvenir_id IS NOT NULL;");

            migrationBuilder.DropForeignKey(
                name: "fk_photos_souvenirs_souvenir_id",
                table: "photos");

            migrationBuilder.DropTable(
                name: "souvenir_dogs");

            migrationBuilder.DropTable(
                name: "souvenirs");

            migrationBuilder.DropIndex(
                name: "ix_photos_created_at_drafts",
                table: "photos");

            migrationBuilder.DropIndex(
                name: "ix_photos_souvenir_id_position",
                table: "photos");

            migrationBuilder.DropColumn(
                name: "souvenir_id",
                table: "photos");
        }
    }
}
