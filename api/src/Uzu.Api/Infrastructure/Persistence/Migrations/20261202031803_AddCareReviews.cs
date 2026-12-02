using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCareReviews : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "care_reviews",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    care_request_id = table.Column<Guid>(type: "uuid", nullable: false),
                    author_id = table.Column<Guid>(type: "uuid", nullable: true),
                    subject_user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    rating = table.Column<int>(type: "integer", nullable: false),
                    text = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    published_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    removed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_care_reviews", x => x.id);
                    table.CheckConstraint("ck_care_reviews_rating", "rating BETWEEN 1 AND 5");
                    table.CheckConstraint("ck_care_reviews_text_length", "char_length(text) >= 10");
                    table.ForeignKey(
                        name: "fk_care_reviews_care_requests_care_request_id",
                        column: x => x.care_request_id,
                        principalTable: "care_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_care_reviews_users_author_id",
                        column: x => x.author_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_care_reviews_users_subject_user_id",
                        column: x => x.subject_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_care_reviews_author_id",
                table: "care_reviews",
                column: "author_id");

            migrationBuilder.CreateIndex(
                name: "ix_care_reviews_care_request_id_author_id",
                table: "care_reviews",
                columns: new[] { "care_request_id", "author_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_care_reviews_subject_user_id_published_at_id",
                table: "care_reviews",
                columns: new[] { "subject_user_id", "published_at", "id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "care_reviews");
        }
    }
}
