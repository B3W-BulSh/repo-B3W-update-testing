# Manager profile and monthly unit rent

## Pricing decision

- Follow FR-1-03 and BR-FIN-03. Use the effective facility rate for the selected unit type. Display the monthly rent for the entire unit. Area and volume remain descriptive.
- The Manager map displays the stored type and dimensions as read-only. A missing monthly rate appears as “—”.
- Manager shows today's rate at the facility. A quote for a future start may use another effective rate. FR-4-04 protects existing snapshots.
- Keep the category surcharge configuration separate. The booking engine does not add this metadata to rent. No changes to deposits, booking fees, VAT, insurance or promotions.
- Legacy SQL columns and pricing-config endpoints remain for compatibility. The Manager response uses monthlyRate instead of customMonthlyRate and basePricePerSqm. Deploy the API and frontend together. The pricing change alone requires no migration. For staff assignment, see [the map rollout](manager-unit-map.md).

## Regression checks

- FacilityManagerServiceTests.UnitRent_UsesFacilityRateRegardlessOfDimensionsOrLegacyPrice covers create, rejected resize, list, future rates and booking fee preservation.
- Demo facility 1, Gobox1-A1 shows 2,000 VND per month. Open the model and verify the small standard type. The editor has no type or size fields. Do not save demo changes.
- frontend/e2e/manager-profile.spec.js covers dashboard to profile navigation, theme, language, permissions and mobile navigation. Keep employee assignment and HR locks. Customer-only emergency and VAT fields stay out of the Manager form.
- GetFacilityStaffsAsync_IncludesInactiveStaff_WithUserStatusInactive now expects two staff records. The seeded facility manager is excluded from the staff list. Inactive staff remain visible in the directory and cannot be assigned through the map.
