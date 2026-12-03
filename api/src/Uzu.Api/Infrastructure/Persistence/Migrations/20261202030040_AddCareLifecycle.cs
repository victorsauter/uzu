using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCareLifecycle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "care_id",
                table: "souvenirs",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_souvenirs_care_id_created_at",
                table: "souvenirs",
                columns: new[] { "care_id", "created_at" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_souvenirs_walk_or_care",
                table: "souvenirs",
                sql: "walk_id IS NULL OR care_id IS NULL");

            migrationBuilder.AddForeignKey(
                name: "fk_souvenirs_cares_care_id",
                table: "souvenirs",
                column: "care_id",
                principalTable: "cares",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_souvenirs_cares_care_id",
                table: "souvenirs");

            migrationBuilder.DropIndex(
                name: "ix_souvenirs_care_id_created_at",
                table: "souvenirs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_souvenirs_walk_or_care",
                table: "souvenirs");

            migrationBuilder.DropColumn(
                name: "care_id",
                table: "souvenirs");
        }
    }
}
