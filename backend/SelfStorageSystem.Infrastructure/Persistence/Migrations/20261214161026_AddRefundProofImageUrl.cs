using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SelfStorageSystem.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRefundProofImageUrl : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "is_bookable",
                schema: "core",
                table: "unit_types",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "size_code",
                schema: "core",
                table: "unit_types",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "storage_mode",
                schema: "core",
                table: "unit_types",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "base_price_per_sqm",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "category_surcharge",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "custom_area_m2",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "custom_height_m",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "custom_length_m",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "custom_monthly_rate",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "custom_width_m",
                schema: "core",
                table: "storage_units",
                type: "decimal(18,2)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "grid_col",
                schema: "core",
                table: "storage_units",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "grid_col_span",
                schema: "core",
                table: "storage_units",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "grid_row",
                schema: "core",
                table: "storage_units",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "grid_row_span",
                schema: "core",
                table: "storage_units",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "image_url",
                schema: "core",
                table: "storage_units",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "storage_category",
                schema: "core",
                table: "storage_units",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "assigned_at",
                schema: "core",
                table: "reservations",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "assigned_staff_id",
                schema: "core",
                table: "reservations",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "goods_categories_json",
                schema: "core",
                table: "reservations",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "goods_description",
                schema: "core",
                table: "reservations",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "proof_image_url",
                schema: "core",
                table: "refunds",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "booking_contacts",
                schema: "core",
                columns: table => new
                {
                    reservation_id = table.Column<long>(type: "bigint", nullable: false),
                    full_name = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    phone_number = table.Column<string>(type: "nvarchar(25)", maxLength: 25, nullable: false),
                    identity_number = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    email = table.Column<string>(type: "nvarchar(254)", maxLength: 254, nullable: false),
                    address = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_booking_contacts", x => x.reservation_id);
                });

            migrationBuilder.CreateTable(
                name: "booking_terms",
                schema: "core",
                columns: table => new
                {
                    reservation_id = table.Column<long>(type: "bigint", nullable: false),
                    months = table.Column<int>(type: "int", nullable: false),
                    rent_discount_percent = table.Column<int>(type: "int", nullable: false),
                    vat_percent = table.Column<decimal>(type: "decimal(9,4)", nullable: false),
                    plan_code = table.Column<string>(type: "varchar(12)", nullable: true),
                    declared_value = table.Column<decimal>(type: "decimal(15,0)", nullable: true),
                    coverage_cap = table.Column<decimal>(type: "decimal(15,0)", nullable: true),
                    premium = table.Column<decimal>(type: "decimal(14,0)", nullable: false),
                    evidence_json = table.Column<string>(type: "varchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_booking_terms", x => x.reservation_id);
                    table.ForeignKey(
                        name: "FK_booking_terms_reservations_reservation_id",
                        column: x => x.reservation_id,
                        principalSchema: "core",
                        principalTable: "reservations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "pricing_configs",
                schema: "core",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    price_per_square_meter = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_pricing_configs", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "storage_categories",
                schema: "core",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    surcharge_amount = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    is_active = table.Column<bool>(type: "bit", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_storage_categories", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_reservations_assigned_staff_id",
                schema: "core",
                table: "reservations",
                column: "assigned_staff_id");

            migrationBuilder.AddForeignKey(
                name: "FK_reservations_assigned_staff",
                schema: "core",
                table: "reservations",
                column: "assigned_staff_id",
                principalSchema: "core",
                principalTable: "employee_profiles",
                principalColumn: "user_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_reservations_assigned_staff",
                schema: "core",
                table: "reservations");

            migrationBuilder.DropTable(
                name: "booking_contacts",
                schema: "core");

            migrationBuilder.DropTable(
                name: "booking_terms",
                schema: "core");

            migrationBuilder.DropTable(
                name: "pricing_configs",
                schema: "core");

            migrationBuilder.DropTable(
                name: "storage_categories",
                schema: "core");

            migrationBuilder.DropIndex(
                name: "IX_reservations_assigned_staff_id",
                schema: "core",
                table: "reservations");

            migrationBuilder.DropColumn(
                name: "is_bookable",
                schema: "core",
                table: "unit_types");

            migrationBuilder.DropColumn(
                name: "size_code",
                schema: "core",
                table: "unit_types");

            migrationBuilder.DropColumn(
                name: "storage_mode",
                schema: "core",
                table: "unit_types");

            migrationBuilder.DropColumn(
                name: "base_price_per_sqm",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "category_surcharge",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "custom_area_m2",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "custom_height_m",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "custom_length_m",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "custom_monthly_rate",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "custom_width_m",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "grid_col",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "grid_col_span",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "grid_row",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "grid_row_span",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "image_url",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "storage_category",
                schema: "core",
                table: "storage_units");

            migrationBuilder.DropColumn(
                name: "assigned_at",
                schema: "core",
                table: "reservations");

            migrationBuilder.DropColumn(
                name: "assigned_staff_id",
                schema: "core",
                table: "reservations");

            migrationBuilder.DropColumn(
                name: "goods_categories_json",
                schema: "core",
                table: "reservations");

            migrationBuilder.DropColumn(
                name: "goods_description",
                schema: "core",
                table: "reservations");

            migrationBuilder.DropColumn(
                name: "proof_image_url",
                schema: "core",
                table: "refunds");
        }
    }
}
