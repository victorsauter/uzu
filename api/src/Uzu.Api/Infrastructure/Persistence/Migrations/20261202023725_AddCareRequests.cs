using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NetTopologySuite.Geometries;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCareRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "care_requests",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_by_id = table.Column<Guid>(type: "uuid", nullable: true),
                    kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    place = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    repeat_weekly = table.Column<bool>(type: "boolean", nullable: false),
                    repeat_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    series_stopped_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    note = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    target_user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    is_published = table.Column<bool>(type: "boolean", nullable: false),
                    area = table.Column<Point>(type: "geography(Point, 4326)", nullable: true),
                    area_label = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    removed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_care_requests", x => x.id);
                    table.CheckConstraint("ck_care_requests_ends_after_start", "ends_at > starts_at");
                    table.ForeignKey(
                        name: "fk_care_requests_users_created_by_id",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_care_requests_users_target_user_id",
                        column: x => x.target_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "care_applications",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    care_request_id = table.Column<Guid>(type: "uuid", nullable: false),
                    carer_id = table.Column<Guid>(type: "uuid", nullable: false),
                    origin = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    message = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_care_applications", x => x.id);
                    table.ForeignKey(
                        name: "fk_care_applications_care_requests_care_request_id",
                        column: x => x.care_request_id,
                        principalTable: "care_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_care_applications_users_carer_id",
                        column: x => x.carer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "care_request_dogs",
                columns: table => new
                {
                    care_request_id = table.Column<Guid>(type: "uuid", nullable: false),
                    dog_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_care_request_dogs", x => new { x.care_request_id, x.dog_id });
                    table.ForeignKey(
                        name: "fk_care_request_dogs_care_requests_care_request_id",
                        column: x => x.care_request_id,
                        principalTable: "care_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_care_request_dogs_dogs_dog_id",
                        column: x => x.dog_id,
                        principalTable: "dogs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "cares",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    care_request_id = table.Column<Guid>(type: "uuid", nullable: false),
                    carer_id = table.Column<Guid>(type: "uuid", nullable: true),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    cancelled_by_id = table.Column<Guid>(type: "uuid", nullable: true),
                    cancel_reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    reminder_sent_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_cares", x => x.id);
                    table.CheckConstraint("ck_cares_ends_after_start", "ends_at > starts_at");
                    table.ForeignKey(
                        name: "fk_cares_care_requests_care_request_id",
                        column: x => x.care_request_id,
                        principalTable: "care_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_cares_users_cancelled_by_id",
                        column: x => x.cancelled_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_cares_users_carer_id",
                        column: x => x.carer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "ix_care_applications_care_request_id_carer_id",
                table: "care_applications",
                columns: new[] { "care_request_id", "carer_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_care_applications_carer_id",
                table: "care_applications",
                column: "carer_id");

            migrationBuilder.CreateIndex(
                name: "ix_care_request_dogs_dog_id",
                table: "care_request_dogs",
                column: "dog_id");

            migrationBuilder.CreateIndex(
                name: "ix_care_requests_area",
                table: "care_requests",
                column: "area")
                .Annotation("Npgsql:IndexMethod", "gist");

            migrationBuilder.CreateIndex(
                name: "ix_care_requests_created_by_id",
                table: "care_requests",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_care_requests_status_starts_at",
                table: "care_requests",
                columns: new[] { "status", "starts_at" });

            migrationBuilder.CreateIndex(
                name: "ix_care_requests_target_user_id",
                table: "care_requests",
                column: "target_user_id");

            migrationBuilder.CreateIndex(
                name: "ix_cares_cancelled_by_id",
                table: "cares",
                column: "cancelled_by_id");

            migrationBuilder.CreateIndex(
                name: "ix_cares_care_request_id_starts_at",
                table: "cares",
                columns: new[] { "care_request_id", "starts_at" });

            migrationBuilder.CreateIndex(
                name: "ix_cares_carer_id_starts_at",
                table: "cares",
                columns: new[] { "carer_id", "starts_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "care_applications");

            migrationBuilder.DropTable(
                name: "care_request_dogs");

            migrationBuilder.DropTable(
                name: "cares");

            migrationBuilder.DropTable(
                name: "care_requests");
        }
    }
}
