using Microsoft.EntityFrameworkCore.Migrations;
using NetTopologySuite.Geometries;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddHomeArea : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Point>(
                name: "home_area",
                table: "users",
                type: "geography(Point, 4326)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "home_area_label",
                table: "users",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_home_area_label_with_point",
                table: "users",
                sql: "(home_area IS NULL) = (home_area_label IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_users_home_area_label_with_point",
                table: "users");

            migrationBuilder.DropColumn(
                name: "home_area",
                table: "users");

            migrationBuilder.DropColumn(
                name: "home_area_label",
                table: "users");
        }
    }
}
