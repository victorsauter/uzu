using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddIdentityHolds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "identity_holds",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    identity_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    blocker_id = table.Column<Guid>(type: "uuid", nullable: true),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_identity_holds", x => x.id);
                    table.CheckConstraint("ck_identity_holds_blocker_with_block", "(kind = 'Block') = (blocker_id IS NOT NULL)");
                    table.ForeignKey(
                        name: "fk_identity_holds_users_blocker_id",
                        column: x => x.blocker_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_identity_holds_blocker_id",
                table: "identity_holds",
                column: "blocker_id");

            migrationBuilder.CreateIndex(
                name: "ix_identity_holds_expires_at",
                table: "identity_holds",
                column: "expires_at");

            migrationBuilder.CreateIndex(
                name: "ix_identity_holds_identity_hash",
                table: "identity_holds",
                column: "identity_hash");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "identity_holds");
        }
    }
}
