-- Test-only inputs for LiveSql scenarios referencing the original unit IDs and rates.
SET IDENTITY_INSERT [core].[unit_types] ON;

INSERT INTO [core].unit_types (
    id, code, name, width_m, length_m, height_m,
    climate_controlled, max_weight_kg, description
)

VALUES
    (1, 'S-DRY', 'Small Dry Goods Storage 3 m2', 1.50, 2.00, 2.50, 0, 600, 'Ambient dry storage optimal for non-perishable food, grains, boxes, and documents'),
    (2, 'M-DRY', 'Medium Dry Goods Storage 6 m2', 2.00, 3.00, 2.50, 0, 1200, 'Spacious ambient dry storage room for packaged inventory, textiles, and household furniture'),
    (3, 'M-SEAFOOD', 'Medium Seafood & Deep Freeze Storage 6 m2', 2.00, 3.00, 2.50, 1, 1000, 'Sub-zero cold storage specially calibrated for seafood preservation, frozen fish, and perishables'),
    (4, 'L-WARM', 'Large Heated Warm Storage 10 m2', 2.50, 4.00, 2.80, 1, 2000, 'Warmed temperature-regulated storage (22C to 26C) for musical instruments, delicate crafts, and audio gear'),
    (5, 'XL-CLIMATE', 'Extra Large Climate-Controlled Storage 16 m2', 4.00, 4.00, 3.00, 1, 3500, 'High-capacity dual climate and humidity controlled storage for commercial enterprise logistics'),
    (6, 'MINI-DRY', 'Mini Smart Dry Locker 1 m2', 1.00, 1.00, 1.20, 0, 200, 'High-security compact dry locker for personal gadgets, travel luggage, and confidential papers'),
    (7, 'S-SEAFOOD', 'Small Seafood Cold Storage 3 m2', 1.50, 2.00, 2.50, 1, 600, 'Compact chilled cold room for seafood samples, fishery batches, and frozen food containers'),
    (8, 'M-WARM', 'Medium Heated Warm Storage 6 m2', 2.00, 3.00, 2.50, 1, 1200, 'Medium heated constant-temperature unit designed for wooden instruments, vintage art, and dry electronics');

SET IDENTITY_INSERT [core].[unit_types] OFF;

SET IDENTITY_INSERT [core].[storage_units] ON;

INSERT INTO [core].storage_units (
    id, facility_id, unit_type_id, area_id, unit_code,
    floor_label, zone_label, physical_status, is_listed
)

VALUES
    (1, 1, 1, 3, 'A-101', '1', 'A', 'available', 1),
    (2, 1, 1, 3, 'A-102', '1', 'A', 'available', 1),
    (3, 1, 2, 3, 'A-105', '1', 'A', 'available', 1),
    (4, 1, 3, 3, 'A-108', '1', 'A', 'available', 1),
    (5, 2, 1, 5, 'HN-101', '1', 'A', 'available', 1),
    (6, 2, 2, 5, 'HN-105', '1', 'A', 'available', 1);

SET IDENTITY_INSERT [core].[storage_units] OFF;

INSERT INTO [core].unit_map_positions (
    unit_id, area_id, x, y, width, height, rotation_degrees
)
VALUES
    (1, 3, 10, 10, 15, 20, 0),
    (2, 3, 30, 10, 15, 20, 0),
    (3, 3, 50, 10, 20, 30, 0),
    (4, 3, 75, 10, 20, 30, 0),
    (5, 5, 10, 10, 15, 20, 0),
    (6, 5, 30, 10, 20, 30, 0);

SET IDENTITY_INSERT [core].[price_ranges] ON;

INSERT INTO [core].price_ranges (
    id, unit_type_id, min_monthly_rate, max_monthly_rate,
    valid_from, valid_to, created_by
)

VALUES
    (1, 1, 700000, 1300000, CONVERT(date, '2026-01-01', 23), NULL, 5),
    (2, 2, 1200000, 2200000, CONVERT(date, '2026-01-01', 23), NULL, 5),
    (3, 3, 1700000, 3000000, CONVERT(date, '2026-01-01', 23), NULL, 5);

SET IDENTITY_INSERT [core].[price_ranges] OFF;

SET IDENTITY_INSERT [core].[facility_rates] ON;

INSERT INTO [core].facility_rates (
    id, facility_id, unit_type_id, monthly_rate, deposit_amount,
    booking_fee, valid_from, valid_to, created_by
)

VALUES
    (1, 1, 1, 900000, 900000, 50000, CONVERT(date, '2026-01-01', 23), NULL, 4),
    (2, 1, 2, 1500000, 1500000, 50000, CONVERT(date, '2026-01-01', 23), NULL, 4),
    (3, 1, 3, 2100000, 2100000, 75000, CONVERT(date, '2026-01-01', 23), NULL, 4),
    (4, 2, 1, 850000, 850000, 50000, CONVERT(date, '2026-01-01', 23), NULL, 4),
    (5, 2, 2, 1400000, 1400000, 50000, CONVERT(date, '2026-01-01', 23), NULL, 4);

SET IDENTITY_INSERT [core].[facility_rates] OFF;
