using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRemovedContentIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_souvenirs_removed_at",
                table: "souvenirs",
                column: "removed_at",
                filter: "removed_at IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_photos_removed_at",
                table: "photos",
                column: "removed_at",
                filter: "removed_at IS NOT NULL AND purged_at IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_souvenirs_removed_at",
                table: "souvenirs");

            migrationBuilder.DropIndex(
                name: "ix_photos_removed_at",
                table: "photos");
        }
    }
}
