using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Uzu.Api.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrganizationApprovedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "approved_at",
                table: "organizations",
                type: "timestamp with time zone",
                nullable: true);

            // Organisations approved before the column exists (V2 spec §3.1, ADR 0078): the approved ones, and the rejected
            // ones that have a walk, or a membership other than their owner's whatever its status, since a walk and a join
            // request both required an approval. The real date is not known: the creation date stands for it.
            migrationBuilder.Sql(
                """
                UPDATE organizations AS o
                SET approved_at = o.created_at
                WHERE o.status = 'Approved'
                   OR (o.status = 'Rejected'
                       AND (EXISTS (SELECT 1 FROM walks AS w WHERE w.organization_id = o.id)
                            OR EXISTS (SELECT 1 FROM memberships AS m
                                       WHERE m.organization_id = o.id AND m.role <> 'Owner')));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "approved_at",
                table: "organizations");
        }
    }
}
