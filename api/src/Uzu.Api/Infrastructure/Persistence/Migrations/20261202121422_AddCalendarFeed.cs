using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCalendarFeed : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "calendar_feed_created_at",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "calendar_feed_id",
                table: "users",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_users_calendar_feed_id",
                table: "users",
                column: "calendar_feed_id",
                unique: true,
                filter: "calendar_feed_id IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_calendar_feed_with_creation",
                table: "users",
                sql: "(calendar_feed_id IS NULL) = (calendar_feed_created_at IS NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_users_calendar_feed_id",
                table: "users");

            migrationBuilder.DropCheckConstraint(
                name: "ck_users_calendar_feed_with_creation",
                table: "users");

            migrationBuilder.DropColumn(
                name: "calendar_feed_created_at",
                table: "users");

            migrationBuilder.DropColumn(
                name: "calendar_feed_id",
                table: "users");
        }
    }
}
