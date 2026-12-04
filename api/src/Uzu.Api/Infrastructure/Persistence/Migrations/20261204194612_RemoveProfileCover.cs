using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Removes the profile cover (V2 spec §4.1, ADR 0069): queues the name of every cover file (original and variant) in
    /// <c>cover_file_erasures</c>, for <c>CoverFileErasureJob</c> to erase from the storage, and clears the cover columns of
    /// <c>users</c>, in the same transaction: a file is queued exactly when nothing reaches it any more.
    /// </summary>
    /// <remarks>
    /// The three cover columns are cleared, not dropped: the model no longer maps them, but the version still running during
    /// a deployment reads them until it stops. A later migration, in a later release, queues whatever that version may have
    /// written meanwhile and drops them (ADR 0069). <see cref="Down"/> drops the queue: the covers it lists are not restored.
    /// </remarks>
    public partial class RemoveProfileCover : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "cover_file_erasures",
                columns: table => new
                {
                    file_name = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_cover_file_erasures", x => x.file_name);
                });

            migrationBuilder.Sql(QueueAndClearCovers);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "cover_file_erasures");
        }

        /// <summary>
        /// Queues the cover files still named on <c>users</c> (a variant may carry its original's name: queued once) and clears
        /// the three columns. Safe to run again: a name already queued is skipped, and cleared rows give nothing more.
        /// </summary>
        internal const string QueueAndClearCovers = """
            INSERT INTO cover_file_erasures (file_name)
            SELECT cover_photo_file_name FROM users WHERE cover_photo_file_name IS NOT NULL
            UNION
            SELECT cover_thumbnail_file_name FROM users WHERE cover_thumbnail_file_name IS NOT NULL
            ON CONFLICT (file_name) DO NOTHING;

            UPDATE users
            SET cover_photo_file_name = NULL, cover_thumbnail_file_name = NULL, cover_placeholder = NULL
            WHERE cover_photo_file_name IS NOT NULL OR cover_thumbnail_file_name IS NOT NULL OR cover_placeholder IS NOT NULL;
            """;
    }
}
