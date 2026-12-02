using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Unified conversations (task 56, ADR 0052). Every existing walk thread moves under a walk conversation that has the
    /// walk's id: <c>messages.walk_id</c> becomes <c>messages.conversation_id</c> unchanged, so ids and order are kept, and
    /// one conversation is created per walk that has messages (dated by its first and last messages). Existing care
    /// applications get their care conversation, with the creator and the candidate as members. Down puts
    /// <c>walk_id</c> back from the walk conversations; messages of direct and care conversations cannot go back and are
    /// deleted (no production data, plan "Common rules").
    /// </summary>
    public partial class AddConversations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_messages_walks_walk_id",
                table: "messages");

            migrationBuilder.RenameColumn(
                name: "walk_id",
                table: "messages",
                newName: "conversation_id");

            migrationBuilder.RenameIndex(
                name: "ix_messages_walk_id_created_at_id",
                table: "messages",
                newName: "ix_messages_conversation_id_created_at_id");

            migrationBuilder.CreateTable(
                name: "conversations",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    walk_id = table.Column<Guid>(type: "uuid", nullable: true),
                    care_application_id = table.Column<Guid>(type: "uuid", nullable: true),
                    direct_key = table.Column<string>(type: "character varying(65)", maxLength: 65, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_message_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_conversations", x => x.id);
                    table.CheckConstraint("ck_conversations_care", "care_application_id IS NULL OR kind = 'Care'");
                    table.CheckConstraint("ck_conversations_direct", "(kind = 'Direct') = (direct_key IS NOT NULL)");
                    table.CheckConstraint("ck_conversations_walk", "(kind = 'Walk') = (walk_id IS NOT NULL)");
                    table.ForeignKey(
                        name: "fk_conversations_care_applications_care_application_id",
                        column: x => x.care_application_id,
                        principalTable: "care_applications",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_conversations_walks_walk_id",
                        column: x => x.walk_id,
                        principalTable: "walks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "conversation_members",
                columns: table => new
                {
                    conversation_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    last_read_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_conversation_members", x => new { x.conversation_id, x.user_id });
                    table.ForeignKey(
                        name: "fk_conversation_members_conversations_conversation_id",
                        column: x => x.conversation_id,
                        principalTable: "conversations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_conversation_members_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_conversation_members_user_id",
                table: "conversation_members",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "ix_conversations_care_application_id",
                table: "conversations",
                column: "care_application_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_conversations_direct_key",
                table: "conversations",
                column: "direct_key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_conversations_last_message_at",
                table: "conversations",
                column: "last_message_at");

            migrationBuilder.CreateIndex(
                name: "ix_conversations_walk_id",
                table: "conversations",
                column: "walk_id",
                unique: true);

            // One walk conversation per walk that has messages, with the walk's id.
            migrationBuilder.Sql(
                """
                INSERT INTO conversations (id, kind, walk_id, created_at, last_message_at)
                SELECT conversation_id, 'Walk', conversation_id, min(created_at), max(created_at)
                FROM messages
                GROUP BY conversation_id;
                """);

            // One care conversation per existing application, between the request's creator and the candidate.
            migrationBuilder.Sql(
                """
                INSERT INTO conversations (id, kind, care_application_id, created_at)
                SELECT gen_random_uuid(), 'Care', a.id, a.created_at FROM care_applications a;

                INSERT INTO conversation_members (conversation_id, user_id)
                SELECT c.id, a.carer_id
                FROM conversations c JOIN care_applications a ON a.id = c.care_application_id
                UNION
                SELECT c.id, r.created_by_id
                FROM conversations c
                JOIN care_applications a ON a.id = c.care_application_id
                JOIN care_requests r ON r.id = a.care_request_id
                WHERE r.created_by_id IS NOT NULL;
                """);

            migrationBuilder.AddForeignKey(
                name: "fk_messages_conversations_conversation_id",
                table: "messages",
                column: "conversation_id",
                principalTable: "conversations",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Only walk messages can go back: their conversation id becomes the walk id again; the others are deleted.
            migrationBuilder.Sql(
                """
                DELETE FROM messages m USING conversations c WHERE c.id = m.conversation_id AND c.kind <> 'Walk';
                UPDATE messages m SET conversation_id = c.walk_id
                FROM conversations c
                WHERE c.id = m.conversation_id AND c.kind = 'Walk' AND c.walk_id <> c.id;
                """);

            migrationBuilder.DropForeignKey(
                name: "fk_messages_conversations_conversation_id",
                table: "messages");

            migrationBuilder.DropTable(
                name: "conversation_members");

            migrationBuilder.DropTable(
                name: "conversations");

            migrationBuilder.RenameColumn(
                name: "conversation_id",
                table: "messages",
                newName: "walk_id");

            migrationBuilder.RenameIndex(
                name: "ix_messages_conversation_id_created_at_id",
                table: "messages",
                newName: "ix_messages_walk_id_created_at_id");

            migrationBuilder.AddForeignKey(
                name: "fk_messages_walks_walk_id",
                table: "messages",
                column: "walk_id",
                principalTable: "walks",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
