# Software Requirements Specification (SRS)

## Self-Storage Facility Rental and Management System
### Hệ thống quản lý và cho thuê kho lưu trữ tự phục vụ

| Item | Value |
|---|---|
| Course | SWP391 |
| Document version | 1.20 |
| Date | 19/12/2026 |
| Status | Draft for review |
| Baseline code | branch `dev` of the monorepo (commit `1cba986`) |

### Revision history

| Version | Date | Description |
|---|---|---|
| 1.0 | 01/12/2026 | First version. Based on the teacher's topic description (5 actors, Flows 1–7) and the current source code. |
| 1.1 | 02/12/2026 | Checked against the code. Fixed broken references and baseline; aligned state models, entity count and liquidation default with the code; added missing gaps (password reset, facility price permissions, locked-account sessions, promotion condition limit, unit transitions). |
| 1.2 | 12/12/2026 | Rewrote Flows 4–7 (sections 4.4–4.7) with ideas from the public QueenKho project of another team, rewritten for GoBox and checked against the code on `dev` (`68f501d`). Each requirement has a Code column (exists / partial / proposed). Requirement IDs of Flows 4–5 changed; references updated. |
| 1.3 | 12/12/2026 | Staff work follows the task-board model of the QueenKho project (rewritten for GoBox): no staff shifts; tasks are due at desk closing time; the original open-task rule for check-in and move-out was superseded by 1.8. Changed FR-2-02, FR-5-09, FR-5-10, FR-5-13, BR-OPS-01; added FR-5-14 to FR-5-16. The code still has shifts (FR-5-16). |
| 1.4 | 12/12/2026 | Added the expected arrival time for check-in (FR-2-01, FR-2-02): chosen at booking within desk hours, default 09:00, shown on the check-in task; not a slot. Follows the default appointment time rule of the QueenKho project. |
| 1.5 | 14/12/2026 | Rewrote Flow 4 (section 4.4) and Flow 5 (section 4.5) with complete, testable requirements and code status checked on `dev` (`206fe44`): system-wide policy versions per type (#27), allowed policy values (#151, #152, #153), rate from a date (#157), revenue figures, FM reservation list (#62). Added FR-4-14 to FR-4-16 and FR-5-17 to FR-5-21. Added goods insurance and damage compensation (FR-1-14, FR-1-15, FR-7-12 to FR-7-18, BR-INS-01 to BR-INS-06), not implemented yet. The idea comes from the lecturer's feedback of 04/11/2026 to teams with this topic, as recorded in the public QueenKho project of another team; rewritten for GoBox. Rewrote section 9 as measurable NFRs (NFR-01 to NFR-29) with status. Updated sections 1.2, 7, 10, 11 and 12. |
| 1.6 | 14/12/2026 | Adopted the GoBox Core SQL inventory and shared illustrative 3D map for Customer and Facility Manager. Revised UC-22, FR-1-04 and FR-5-02–04. Map status reflects the local implementation pending integration. Confirmed the booking gap for FR-2-01–02. |
| 1.7 | 15/12/2026 | Flow 2 (#215) updates FR-2-03–05 for counter verification and distinguishes the check-in code from access credentials. |
| 1.8 | 15/12/2026 | FM assignment is mandatory for check-in and move-out inspection (#226, #227). Updated FR-5-08, FR-5-09, FR-5-13–15 and the permissions matrix. This supersedes the self-assignment rule in 1.3 for these tasks. |
| 1.9 | 17/12/2026 | Booking receipt and ticket privacy (#240), reservation-specific check-in (#263), assignment and map (#189, #241), maintenance and retirement of shifts (#184). |
| 1.10 | 17/12/2026 | #181. Actual check-in determines whether the goods insurance premium is refundable. |
| 1.11 | 18/12/2026 | #244. Standardized facility names (`FB18`), clarified storage unit status definitions (`FB15`, `FB16`), and added the event-to-channel notification matrix (`FB27`). |
| 1.12 | 18/12/2026 | #294. Added FR-1-16: the customer views and prints the rental agreement as a formal document, with the lessor seal shown only for paid reservations. |
| 1.13 | 18/12/2026 | Added original agreement snapshots and historical extracts (FR-1-16a). Clarified damage liability, settlement evidence, payment deadline and civil remedies in booking section 7 and rental agreement Article 10 (FR-3-13a). |
| 1.14 | 18/12/2026 | FR-1-16b and FR-1-16c. Added pre-payment agreement review, pricing confirmation, protection details and shared bilingual clauses. FR-4-08 and BR-REN-02 clarify zero fees without an applicable rule and remove the separate SQL surcharge. |
| 1.15 | 19/12/2026 | #298. Updated Baseline code, FR 4.4–4.6 status, section 9 NFRs (`NFR-04`, `NFR-20`, `NFR-24`) and section 11 traceability against `dev` (`1cba986`). |
| 1.16 | 19/12/2026 | Defined portal access, facility scope for mixed roles, BOM policy operations and Admin oversight (FR-8-04, section 10). |
| 1.17 | 19/12/2026 | FR-4-17–20. BOM designs and publishes warehouse zones. Updated the shared map rules and role matrix. |
| 1.18 | 19/12/2026 | Bind expired redirects to the account, share the archived contract across portals, add layout undo, discard and quick rates. Limit each facility to two zones. |
| 1.19 | 19/12/2026 | FR-4-17, FR-5-02. Restrict layout changes and capacity expansion to BOM. Retire FM inventory and layout write endpoints. |
| 1.20 | 19/12/2026 | FR-4-17–20 and FR-5-02. Quantity generation only, BOM archive of unused units, conflict recovery. |
| 1.21 | 19/12/2026 | #307 / #340. Changed `BR-REN-04` liquidation threshold from 30 days to **4 days after `EndDate`** (`default_after_days = 4`, `grace_days = 0`); added 5-day customer call follow-up via auto-generated Support Tickets (`EndDate` through `EndDate + 4`); disallowed post-`EndDate` return to `active` or renewal (`overdue -> expired` for move-out only, new contract required to rent again); enforced mandatory 100% deposit forfeiture & goods ownership transfer to enterprise on liquidation (`AGREEMENT_LIQUIDATED` via in-app, SignalR, email). An open move-out request with a requested date on or before `EndDate` stops the call tickets, the post-`EndDate` overdue invoice, the `defaulted` transition and liquidation. An `AUTO-RNW-*` or `AUTO-OVD-*` invoice paid after `EndDate` settles the debt only and does not extend `EndDate`. |

---

## Table of contents

1. [Introduction](#1-introduction)
2. [Overall description](#2-overall-description)
3. [Actors and use cases](#3-actors-and-use-cases)
4. [Functional requirements by flow](#4-functional-requirements-by-flow)
5. [Business rules](#5-business-rules)
6. [State models](#6-state-models)
7. [Data requirements](#7-data-requirements)
8. [External interface requirements](#8-external-interface-requirements)
9. [Non-functional requirements](#9-non-functional-requirements)
10. [Permission matrix](#10-permission-matrix)
11. [Traceability and implementation status](#11-traceability-and-implementation-status)
12. [Open issues](#12-open-issues)

---

## 1. Introduction

### 1.1 Purpose
This document specifies the requirements of the Self-Storage Facility Rental and Management System. It is written for:
- the development team, as the reference for design, coding and testing;
- the teacher/reviewer, to check that the system covers the required actors and flows;
- testers, as the basis for test cases.

### 1.2 Scope
The system lets a self-storage company with several facilities:
- publish its facilities, unit types, sizes, prices and availability;
- take online reservations and payments (deposit, rent, renewal, extra charges);
- hand over units to customers at the facility, control access (PIN, QR, card, key) and take units back;
- manage units, staff, the facility task board, support requests, overdue rentals and refunds per facility;
- set company-wide rental policies and fees, and monitor revenue and usage across all facilities;
- manage user accounts, roles, data access and audit logs.

**Out of scope:**
- Real smart-lock hardware integration. The system stores and "syncs" PINs, but the door driver is simulated.
- Automatic bank payouts for refunds. Refunds are recorded and paid out manually (bank transfer or cash at the counter).
- Delivery/moving services and accounting/ERP export.
- Integration with a real insurance company. Goods insurance (BR-INS-01) is a GoBox cover plan: GoBox pays approved compensation from its own funds. Recovery of money from an insurer is not handled by the system.
- Sharing a unit with other people (authorized members). This feature was deliberately removed from scope. The legacy authorized_access_members table and GET/POST/DELETE authorized-members routes still exist in the backend. They are not part of the supported customer workflow.

### 1.3 Definitions and abbreviations

| Term | Meaning |
|---|---|
| Facility | A physical storage site. Active demo facilities: "Kho Lê Lợi - Chi nhánh Thủ Đức" (`HCM-TD`) and "Kho Ngô Quyền - Chi nhánh Hà Nội" (`HN-CG`) (`FB18`). |
| Unit | One storage space that can be rented, identified by a code such as `A-101`. |
| Unit type | A size class (Small / Medium / Large) with standard dimensions. |
| Reservation | A temporary hold on a unit before payment and check-in. |
| Rental agreement | The contract created after a paid reservation; it covers the rental period. |
| Allocation | The link between a unit and a reservation, agreement or transfer for a time range. It prevents double booking. |
| Handover | The on-site act of giving the unit (and lock/access) to the customer, or taking it back. |
| Check-in | The customer's first arrival to receive the unit. |
| Move-out | The customer returning the unit at the end of the rental. |
| Credential | A means of access: 6-digit PIN, time-limited gate QR, card, key. |
| Delinquency case | A record that tracks an unpaid, overdue agreement. |
| Liquidation | Ending an agreement because of long-term non-payment and handling the goods left in the unit. |
| Charge proposal | An extra fee (damage, cleaning, lost key…) proposed by staff and approved by a manager. |
| CCCD | Vietnamese citizen identity card, used to verify the customer at check-in. |
| VND | Vietnamese dong. All amounts in this document are in VND. |
| FR / NFR / BR | Functional requirement / non-functional requirement / business rule. |

### 1.4 References
- Teacher's topic description (project name, 5 actors, main features, Flows 1–7).
- [docs/ROLES_AND_PERMISSIONS.md](ROLES_AND_PERMISSIONS.md), [API_CONTRACT.md](API_CONTRACT.md), [DB_SCHEMA.md](DB_SCHEMA.md): original design documents.
- [docs/BUSINESS_RULES_ROADMAP.md](BUSINESS_RULES_ROADMAP.md), [docs/qa/TESTING.md](qa/TESTING.md), [BASELINE_VERIFICATION.md, archived](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/BASELINE_VERIFICATION.md): known gaps, business-rule bugs and baseline test results.

### 1.5 Priority levels
- **Must have:** Flows 1–5. The product is not acceptable without them.
- **Nice to have:** Flows 6–7. Planned, delivered if time allows.

---

## 2. Overall description

### 2.1 Product perspective
A new web system with three parts:

```mermaid
flowchart LR
    U[Browser<br/>Customer / Staff / Managers / Admin] --> FE[Frontend SPA<br/>React 19 + Vite]
    FE -->|REST JSON + JWT| API[Backend API<br/>ASP.NET Core 8]
    FE <-->|SignalR| API
    API --> DB[(SQL Server)]
    API --> BG[Background jobs<br/>hold expiry, renewals,<br/>overdue, transfers]
    API <-->|webhook| PAY[SePay / VietQR]
    API --> MAIL[Email SMTP]
    API <--> GG[Google Sign-In]
```

### 2.2 User classes

| Actor | Scope of data | Main goal | Expected skill |
|---|---|---|---|
| Storage Customer | Own data only | Rent, pay for and use a unit | General web user, often on a phone |
| Facility Staff | Assigned facility | Run daily operations at the counter and in the aisles | Trained employee; uses a phone/tablet with a camera |
| Facility Manager | Assigned facility(ies) | Run one facility: units, contracts, staff, approvals | Trained employee |
| Business Operations Manager | All facilities | Set company policies and fees, monitor business performance | Business user, uses reports |
| System Administrator | Whole system (technical) | Manage accounts, roles, permissions and audit. Review business reports and configuration | Technical user |

### 2.3 Operating environment
- Client: current Chrome, Edge, Safari or Firefox on desktop and mobile. Camera access is needed for staff QR scanning.
- Server: .NET 8 runtime, SQL Server 2019 or later.
- Time zone: all business dates use `Asia/Ho_Chi_Minh` (UTC+7).
- Currency: VND only. Language: Vietnamese and English UI text.

### 2.4 Design and implementation constraints
- Backend: ASP.NET Core 8 Web API, Clean Architecture (Domain / Application / Contracts / Infrastructure / API), EF Core 8.
- Frontend: React 19, Vite, Tailwind CSS.
- Database: SQL Server. The baseline schema is created by the SQL scripts in `database/` (clean install + migration scripts); further schema changes must be versioned (EF Core migration or a numbered SQL script), never applied by hand.
- Payment through SePay bank transfer with VietQR codes; payment confirmation comes from the SePay webhook.
- Authentication with JWT; optional Google Sign-In; email OTP for registration.

### 2.5 Assumptions and dependencies
- Each facility has two time frames: **desk hours** (staff work at the counter; default 07:00–21:00, closing time is the due time of staff tasks) and **customer access** (a customer with an active agreement opens the unit with the PIN at any time; an overdue agreement is blocked). There are no staff shifts (FR-5-16).
- The bank/SePay webhook is reachable from the internet in production. In local testing, payment confirmation is simulated. The lecturer demo uses a real bank transfer of 5,000–10,000 VND, confirmed by the SePay webhook (see `docs/qa/real-payment-demo.md`).
- A customer has a valid email and a Vietnamese identity document (CCCD) to verify at check-in.

---

## 3. Actors and use cases

### 3.1 Use case diagram (overview)

```mermaid
flowchart LR
    C((Storage<br/>Customer))
    S((Facility<br/>Staff))
    M((Facility<br/>Manager))
    B((Business Ops<br/>Manager))
    A((System<br/>Admin))
    PAY((SePay))

    subgraph SYS[Self-Storage System]
      F1[Flow 1: Reserve unit]
      F2[Flow 2: Check-in & handover]
      F3[Flow 3: Manage rented units]
      F4[Flow 4: Rules, fees & revenue]
      F5[Flow 5: Facility units & staff]
      F6[Flow 6: Renewal & overdue]
      F7[Flow 7: Support & issues]
      F8[Accounts, roles & audit]
    end

    C --- F1 & F3 & F6 & F7
    S --- F2 & F3 & F7
    M --- F2 & F3 & F5 & F6 & F7
    B --- F4
    A --- F8
    PAY --- F1 & F6
```

### 3.2 Use case list

| ID | Use case | Primary actor | Flow | Priority |
|---|---|---|---|---|
| UC-01 | Register / log in (email + OTP, Google) | All | — | Must |
| UC-02 | Browse facilities, unit types, sizes, prices and availability | Customer (also guest) | 1 | Must |
| UC-03 | Reserve a unit | Customer | 1 | Must |
| UC-04 | Pay an invoice (deposit, rent, renewal, extra charges) | Customer | 1, 3, 6 | Must |
| UC-05 | Cancel a reservation | Customer | 1 | Must |
| UC-06 | Book / view check-in appointment | Customer | 2 | Must |
| UC-07 | Look up reservation and verify customer at arrival | Staff | 2 | Must |
| UC-08 | Hand over unit and access (lock, card, PIN, QR) | Staff | 2 | Must |
| UC-09 | View my rentals, access credentials and handover record | Customer | 3 | Must |
| UC-10 | Change PIN / unlock unit / get gate QR | Customer | 3 | Must |
| UC-11 | Declare stored items | Customer | 3 | Must |
| UC-12 | Request unit transfer (change unit or facility) | Customer | 3 | Must |
| UC-13 | Request move-out and preview deposit refund | Customer | 3 | Must |
| UC-14 | Inspect returned unit and record condition | Staff | 3 | Must |
| UC-15 | Update unit physical status | Staff | 3, 5 | Must |
| UC-16 | Approve refund / pay out refund | Manager / Staff | 3 | Must |
| UC-17 | Manage facility list | Business Ops Manager | 4 | Must |
| UC-18 | Manage rental policies (deposit, renewal, cancellation, return, overdue) | Business Ops Manager | 4 | Must |
| UC-19 | Manage price ranges, extra fees, overdue fees | Business Ops Manager | 4 | Must |
| UC-20 | Manage discounts / fee waivers (promotions) | Business Ops Manager | 4 | Must |
| UC-21 | View and export system-wide reports | Business Ops Manager | 4 | Must |
| UC-22 | Inspect units on the shared facility map, update unit details and manage maintenance | Facility Manager | 5 | Must |
| UC-23 | Assign / reassign a unit to a customer | Facility Manager | 5 | Must |
| UC-24 | Monitor customers, agreements, periods and payment status | Facility Manager | 5 | Must |
| UC-25 | Manage the facility task board and assign tasks to staff | Facility Manager | 5 | Must |
| UC-26 | View facility report (available, rented, revenue, usage, overdue) | Facility Manager | 5 | Must |
| UC-27 | Track staff daily work list | Staff | 5 | Must |
| UC-28 | Approve transfer requests | Facility Manager | 3, 5 | Must |
| UC-29 | Renew a rental | Customer | 6 | Nice |
| UC-30 | Handle overdue / delinquent agreements (remind, late fee, suspend, waive, liquidate) | Facility Manager / Staff / System | 6 | Nice |
| UC-31 | Send support request | Customer | 7 | Nice |
| UC-32 | Handle support ticket, propose extra charge | Staff | 7 | Nice |
| UC-33 | Assign ticket, approve/reject charge proposal | Facility Manager | 7 | Nice |
| UC-34 | Manage user accounts (create, lock/unlock) | System Admin | — | Must |
| UC-35 | Assign roles and facility access | System Admin | — | Must |
| UC-36 | View login history and audit logs | System Admin | — | Must |
| UC-37 | Design, save and publish facility zones | Business Operations Manager | 4 | Must |

---

## 4. Functional requirements by flow

Each flow lists the requirements (FR), the main scenario, alternatives and the business rules (BR, see [section 5](#5-business-rules)) it uses.

### 4.0 Common functions

| ID | Requirement |
|---|---|
| FR-C-01 | The system shall let a visitor register as a Storage Customer with email and password, confirmed by an email OTP. |
| FR-C-02 | The system shall let users log in with email/password or Google Sign-In and issue a JWT. |
| FR-C-03 | The system shall show each user only the menus and data allowed by their role and assigned facility ([section 10](#10-permission-matrix)). |
| FR-C-03a | On session expiry, resume a permitted return path only for the same account in the same tab. For a different or unknown account, use its default dashboard. Ordinary direct links remain role-checked. |
| FR-C-04 | The system shall let users reset a forgotten password through email. |
| FR-C-05 | The system shall send in-app real-time notifications (SignalR) and emails for important events: payment received, reservation expiring, check-in confirmed, renewal due, overdue, ticket updated. |
| FR-C-06 | The system shall let users view and update their own profile. Customers also store phone number, address and identity document information. |
| FR-C-07 | The system shall record every login attempt (success or failure, time, IP, device) and every data-changing action in the audit log. |

#### Notification matrix (FR-C-05, FB27)

| Event | Recipient(s) | Channel(s) | Trigger & key payload |
|---|---|---|---|
| Reservation payment received / confirmed | Customer | In-app (SignalR), Email (SMTP) | SePay webhook confirms full payment (`paid`); includes reservation code, assigned unit, facility address/hours, initial PIN (inactive until handover). |
| Reservation hold expiring / expired | Customer | In-app (SignalR), Email (SMTP) | Hold reaches expiry warning or 15-minute hold expires without payment; releases unit lock back to `available`. |
| Unit reassigned before handover | Customer | In-app (SignalR), Email (SMTP) | Facility Manager changes assigned unit; sends updated unit code and location details. |
| Check-in handover completed | Customer | In-app (SignalR), Email (SMTP) | Staff confirms CCCD & handover; activates 6-digit PIN and agreement (`active`). |
| Move-out scheduled & refund approved | Customer, Facility Manager | In-app (SignalR), Email (SMTP) | Customer schedules move-out; FM approves deposit settlement/refund and records payout. |
| Renewal due / Invoice overdue / Access locked | Customer, Facility Manager | In-app (SignalR), Email (SMTP) | Scheduled job flags upcoming renewal or overdue invoice; suspends PIN access when grace period ends. |
| Support ticket created / replied / resolved | Customer, assigned Staff / Manager | In-app (SignalR), Email (SMTP) | Ticket opened or public reply posted (internal manager notes stay private to staff/manager). |

---

### 4.1 Flow 1 — Storage Unit Reservation (Must have)

**Goal:** a customer finds a suitable unit, holds it, and pays to confirm the reservation.
**Actors:** Storage Customer (primary), SePay (external), System (hold expiry job).

| ID | Requirement |
|---|---|
| FR-1-01 | The system shall list active facilities with address, opening hours, photos and a summary of available units. |
| FR-1-02 | The system shall let the customer filter units by facility, unit type, size (width × length × height, m²) and price range. |
| FR-1-03 | The system shall show, for each unit type at a facility, the monthly rent, deposit, booking fee and the number of available units for the chosen start date and period. |
| FR-1-04 | In My Units, the customer shall open the location map for their own agreement. The map shall highlight their assigned unit, support focus and zoom, and show the shared layout defined in FR-5-04. Other units shall reveal no tenant, contract, staff or status information. Render the assigned zone only. Leave unused positions empty. If the unit is unassigned, missing or part of a legacy facility without a published plan and without exactly 12 listed units, show the applicable explanation without inventing units. |
| FR-1-05 | The customer shall create a reservation by choosing facility, unit type (or a specific available unit), start date and rental period in months (BR-RSV-02). |
| FR-1-06 | The system shall calculate and show the quote before confirmation: rent for the first period, deposit, booking fee, discount (promotion code), tax and total (BR-FIN-01, BR-FIN-04). |
| FR-1-07 | On confirmation the system shall create the reservation in status `awaiting_deposit`, create an `open` invoice, and hold the unit for 15 minutes (BR-RSV-01). |
| FR-1-08 | The system shall never let two active reservations/agreements hold the same unit for overlapping dates (BR-RSV-03). |
| FR-1-09 | The system shall generate a VietQR code with the exact amount and a unique transfer reference for the invoice. |
| FR-1-10 | When the payment webhook confirms the full amount, the system shall mark the invoice `paid`, the reservation `confirmed`, and create the rental agreement in status `draft` pending handover. The receipt shall show the matching agreement number, assigned unit, rental dates, monthly rent and deposit. If the local hold timer reaches zero, check the server outcome before showing expiry. Never substitute another booking’s agreement. The webhook shall be idempotent: a repeated notification must not create a second payment (BR-FIN-05). |
| FR-1-11 | If the hold expires before payment, the system shall automatically set the reservation to `expired`, release the unit and void the invoice. |
| FR-1-12 | The customer shall be able to cancel a reservation. The refund follows the cancellation policy (BR-RSV-05). The customer sees the refund amount before confirming. A paid reservation can be cancelled up to and including the start date; after that it is a no-show (FR-2-11). |
| FR-1-13 | The customer shall see a list of their reservations with status, unit, dates and invoice. |

**Goods insurance at booking (added in version 1.5).** The Code column uses the symbols of [section 4.4](#44-flow-4--business-rules-fee-management-and-revenue-monitoring-must-have).

| ID | Requirement | Code |
|---|---|---|
| FR-1-14 | At booking, the customer shall choose one goods insurance plan from the active plans (BR-INS-01). The free plan is selected by default. The customer may declare the total value of the goods, from 0 to 10,000,000,000 VND. The system shows the cover cap of each plan and the cover cap that applies to this booking (BR-INS-02). The customer must accept the insurance terms to confirm. | ○ Not implemented. No insurance field in `Reservation` or the booking screens |
| FR-1-15 | The quote (FR-1-06) and the first invoice shall show the insurance premium as a separate line: monthly premium × rental months (BR-INS-06). The system shall store the plan, the monthly premium, the declared value and the cover cap on the reservation and the agreement as a snapshot (FR-4-04). The plan does not change until the agreement ends. | Partial (quote, booking and first invoice) |

**Rental agreement document (added in version 1.12).** The Code column uses the symbols of [section 4.4](#44-flow-4--business-rules-fee-management-and-revenue-monitoring-must-have).

| ID | Requirement | Code |
|---|---|---|
| FR-1-16 | The customer shall view and print the rental agreement as a formal document from the payment receipt and from My Units. The layout follows the Vietnamese standard lease form: national header, agreement number, the lessor and the lessee, numbered articles and a two-column signature block. The articles show the agreement data (unit, rent, deposit, rental dates) and the rental terms that the customer accepted at booking. The document shall not show the CCCD number, tax code or bank details. When the reservation is paid, the lessor block shows the GoBox seal and the representative Nguyễn Ngọc Thạch. Before payment it shows "Awaiting payment" and no seal. The seal is an illustration for the demo, not a digital signature. The printed copy is A4 and contains only the document. | ✅ #294, rental detail API |
| FR-1-16a | At booking, record the accepted bilingual wording, release, applicable policy and offered protection prices on the server. Reject stale versions or prices and require renewed confirmation. On agreement creation, freeze those terms with the original parties, unit, location, rent, initial deposit, term and Vietnam signing date. Only the owning customer can retrieve this copy via rental detail. Reprinting after a profile edit, handover, transfer, renewal, charge or policy change shall preserve the original. Changes require separate records. Where no acceptance was archived, show a clearly labelled historical extract using known original fields only. Never impute today's clauses or signature date. | Contract snapshot v1 |
| FR-1-16b | Before creating a new reservation or requesting a payment QR, show the customer the 14-article agreement in the same printable layout, explicitly marked as an unsigned preview. Show the booking contact, facility, requested type, dates, base rent, original deposit, first payment, selected protection, declared value, coverage limit, term premium and indicative daily late rent fee for that facility at quotation. The agreement number, exact unit and signing date remain pending until assigned. Require explicit agreement before submission. Closing the preview creates no reservation. A change of contact, terms, selection or price requires a new review. Reopening an existing confirmed hold does not create a second agreement. Show the representative signature and seal only after payment. | Booking review and FR-1-16a |
| FR-1-16c | The public terms, booking terms and agreement shall share the same ten bilingual sections in articles 4–13, including facility maintenance, lessee duties, personal data protection, force majeure, early termination, deductions, evidence, dispute handling and liability for damage. Article 2 records the quoted prices. Preserve the version accepted by the lessee. New wording does not amend existing agreements. | Terms release 2026-12-18.4 |
| FR-1-16d | Customers and assigned facility managers shall view and print the same archived agreement, including the original terms and seal. Without an archive both see a marked historical record. Live operational data stays separate. | Flow 1 |

**Main scenario**
1. Customer opens the catalog and filters by facility and unit type.
2. System shows available units and prices.
3. Customer chooses a unit, start date and period, and optionally enters a promotion code.
4. System shows the quote. Customer confirms.
5. System creates the reservation and invoice, holds the unit for 15 minutes and shows the VietQR code.
6. Customer pays by bank transfer.
7. SePay calls the webhook; system confirms the payment and the reservation and creates the agreement.
8. System notifies the customer and asks them to book a check-in appointment (Flow 2).

**Alternatives / exceptions**
- 3a. No unit available for the period → system suggests other dates, unit types or facilities.
- 3b. Promotion code invalid, expired or used up → system rejects the code and keeps the normal price.
- 6a. Payment arrives after the hold expired → system records the payment as unallocated and flags it for refund by a manager.
- 6b. Partial payment → invoice becomes `partially_paid`; reservation stays `awaiting_deposit` until paid in full or expired.
- 5a. Another customer takes the last unit first → system refuses with "unit no longer available".

**Postcondition:** reservation `confirmed`, agreement `draft`, unit `reserved`, invoice `paid`.

---

### 4.2 Flow 2 — Storage Check-in and Handover (Must have)

**Goal:** the customer receives the unit at the facility on the scheduled appointment.
**Actors:** Storage Customer, Facility Staff (primary), Facility Manager.

| ID | Requirement |
|---|---|
| FR-2-01 | When booking, the customer shall choose an **expected arrival time** on the start date, between desk opening time and one hour before desk closing (07:00–20:00 by default). If the customer does not choose, the system shall use **09:00**. The time is a notice for staff, not a booked slot: there is no limit on the number of customers per hour (D9). The customer can come at another time on that day during desk hours (BR-OPS-01). |
| FR-2-02 | The check-in task shall show the expected arrival time, and staff shall see the check-in tasks of a day sorted by it. The task is due at desk closing time of the start date (FR-5-10). When the expected arrival time has passed and the customer has not checked in, staff shall contact the customer; the no-show rule is defined later. No staff shifts are used (FR-5-16). |
| FR-2-03 | For a paid, confirmed reservation awaiting handover, only its customer may request a single-use eight-character check-in code in My Units. A code expires after five minutes, five failed attempts, replacement or loss of eligibility. My Units shall show the reservation reference, facility and unit with the code. Each code is scoped to one reservation even when a customer has multiple bookings on the same day. Check-in codes are separate from reservation references and gate PINs. |
| FR-2-04 | Staff shall find an assigned reservation at their facility by reservation reference, phone or name. On the local start date during desk hours, the employee may exchange the code for the registered name and masked identity number. The check-in proof is limited to the reservation, employee and profile for 15 minutes. Existing manager override permissions apply. |
| FR-2-05 | Staff shall compare the original identity document with the holder and booking, explicitly confirm the match and record the verification method and result. Manual document entry remains available if the phone or profile is unavailable. A mismatch blocks handover. Code verification alone shall never activate access. |
| FR-2-06 | If no specific unit was assigned yet, staff or the manager shall assign an available unit of the reserved type (see FR-5-07). |
| FR-2-07 | Staff shall perform a check-in inspection with the customer (lock, door, lighting, cleanliness, damage) and attach photos. |
| FR-2-08 | Staff shall create the handover record: unit, lock/card/key handed over, condition, photos, time, staff, and customer confirmation. |
| FR-2-09 | On handover the system shall set the agreement to `active`, the reservation to `checked_in`/`converted`, the unit to `occupied`, and issue the customer's access credentials (6-digit PIN and gate QR) (BR-RSV-04). |
| FR-2-10 | The customer shall see the handover record (condition and photos) in their account. |
| FR-2-11 | If the customer does not show up by the end of the start date plus the grace period, the system shall mark the reservation `no_show` and apply the cancellation policy (BR-RSV-05). |

**Main scenario**
1. Customer books an appointment slot and arrives at the facility with the QR code.
2. Staff scans the QR code; system shows the reservation, customer and payment status.
3. Staff checks the CCCD and records it.
4. Staff takes the customer to the unit, inspects it together with the customer and takes photos.
5. Staff hands over the lock/card/key and confirms the handover in the system.
6. System activates the agreement, sets the unit to `occupied` and sends the PIN and access instructions to the customer.

**Alternatives / exceptions**
- 2a. Reservation not paid, cancelled, expired or of another facility → staff cannot continue; system shows the reason.
- 3a. Identity does not match → handover refused; event recorded.
- 4a. Assigned unit is damaged or dirty → staff sets it to `maintenance`/`cleaning`, and the manager reassigns an equivalent unit (FR-5-07).
- 1a. Customer comes on another day → staff can serve them if a staffed slot is free; otherwise the customer reschedules.

**Postcondition:** agreement `active`, unit `occupied`, handover record stored, credentials active.

---

### 4.3 Flow 3 — Rented Storage Unit Management (Must have)

**Goal:** the customer uses and manages one or more rented units until they return them.
**Actors:** Storage Customer (primary), Facility Staff, Facility Manager.

| ID | Requirement |
|---|---|
| FR-3-01 | The customer shall see all their agreements (one or more units, possibly in different facilities) with status, unit, facility, start/end date, days remaining and balance due. |
| FR-3-02 | The customer shall see the access credentials of an active agreement: PIN and a gate QR that expires after a short time (BR-ACC-02). |
| FR-3-03 | The customer shall change the 6-digit PIN after entering the current PIN. Weak PINs are rejected and repeated failures lock the function temporarily (BR-ACC-01). |
| FR-3-04 | The customer shall be able to unlock the unit from the app with the PIN. The door relocks automatically after 30 seconds. All access attempts are logged with time, access point and result. |
| FR-3-05 | The system shall block credentials while the agreement has an overdue unpaid invoice (BR-REN-03). |
| FR-3-06 | The customer shall declare the items stored in each unit (name, category, quantity, estimated value, photo) and update the list. |
| FR-3-07 | The customer shall see all invoices and payments of each agreement and pay any open invoice (extra charges, approved damage fees). |
| FR-3-08 | The customer shall request a transfer to another unit or facility (upgrade, downgrade or same size), choosing the target and the move date. The system calculates the price difference and any cleaning fee (BR-TRF-01..05). |
| FR-3-09 | The Facility Manager shall approve or reject a transfer request. After approval and payment (if any), staff hand over the new unit and take back the old one. The old unit is released only after its handover-out is confirmed (BR-TRF-03). |
| FR-3-10 | The customer shall request move-out, choosing a move-out date, and see a preview of the estimated deposit refund (BR-FIN-02). |
| FR-3-11 | Staff shall inspect the returned unit (item by item: good, acceptable, damaged, missing) with photos and record the overall condition. |
| FR-3-12 | If damage or cleaning is needed, staff shall record each item and its cost with evidence at the inspection. The system deducts the cost from the deposit at once; there is no separate FM approval of the charge. The FM checks the result at the refund approval step (D17). Charges that come from a support ticket follow FR-7-10. |
| FR-3-13 | The system shall calculate the final settlement: refund = deposit − unpaid rent − recorded inspection charges. If negative, the system creates an invoice for the difference (BR-FIN-02). |
| FR-3-13a | Booking section 7 and Article 10 of the printable agreement shall state the same terms in Vietnamese and English. The lessee must protect the unit and equipment and compensate actual damage they cause, excluding normal wear and legal exemptions. GoBox shall provide a settlement notice, inspection report, photos and supporting documents. After deposit deductions, the invoiced shortfall is payable by the end of the seventh calendar day after GoBox publishes the invoice together with the report and supporting evidence on the platform (Asia/Ho_Chi_Minh). The lessee may request explanations, review documents and dispute the findings or charges. After the deadline GoBox may demand payment and bring a civil claim in a competent court. This is a manual decision. |
| FR-3-14 | The Facility Manager shall approve the refund; staff or the manager records the payout (bank transfer or cash at the counter) with a reference. |
| FR-3-15 | After move-out the system shall set the agreement to `completed`, revoke all credentials, and set the unit to `cleaning`; when cleaning is done staff set it to `available`. |
| FR-3-16 | Staff shall update the unit status at any time to `available`, `occupied`, `cleaning`, `maintenance`, `damaged`, `pending_inspection` or `out_of_service`, following the allowed transitions ([section 6.1](#61-storage-unit)). Each change is stored in the unit status history. |

**FR-3-13a settlement timing.** Both inspection routes open the shortfall invoice with the inspection report. A signed snapshot requires a summary and photographic evidence for a shortfall. The issue date is day zero. For example, an invoice issued on 18 December is due through 25 December and overdue from 26 December. Existing invoice dates remain unchanged. The publication date is independent of email delivery and customer read receipts.

**Main scenario (move-out)**
1. Customer requests move-out and picks a date; system shows the refund preview.
2. On the date, staff scan the QR and inspect the empty unit with the customer.
3. Staff record the result; if needed, propose charges.
4. Manager approves charges and refund.
5. Refund is paid out; agreement completed; unit goes to cleaning, then available.

**Alternatives / exceptions**
- 2a. Unit not empty → move-out cannot be completed; staff record the reason and reschedule.
- 4a. Charges exceed the deposit → customer receives an invoice for the difference.
- FR-3-08a. Transfer limit reached, target unit not available, or customer has debt → request refused.

---

### 4.4 Flow 4 — Business Rules, Fee Management and Revenue Monitoring (Must have)

**Goal:** the Business Operations Manager (BOM) sets company-wide rules, prices and fees, and monitors business results of all facilities.
**Actor:** Business Operations Manager (primary).
**Preconditions:** the user has the BOM role. The BOM can manage policy and review business performance across facilities. This includes read-only access to agreements, their payment status and aggregate facility dashboards. Detailed work items require an FM assignment at the requested facility. Reservation queues, unit maps, staff and customer lists, work assignments, support conversations, transfers, inspections, charge approvals and refunds belong to facility operations. The BOM role alone grants no access to those operations.

**How to read sections 4.4–4.7.** These sections were rewritten on 12/12/2026. Sections 4.4 and 4.5 were rewritten again on 14/12/2026 (version 1.5). Ideas for the rules came from the public QueenKho project of another team for the same assignment (`Duyhoang1004/QueenKho_Self-Storage-Facility-Rental-and-Management-System`, `docs/business-rules.md` and `docs/kich-ban-demo-7-flow.md`). Each rule was rewritten for GoBox and checked against GoBox code. No text was copied. Numbers that conflict with GoBox decisions (for example the QueenKho cancellation tiers) were not taken. The **Code** column shows what exists on `dev`: commit `206fe44` for sections 4.4 and 4.5 and for every row added in version 1.5; commit `68f501d` for the other rows of sections 4.6 and 4.7.

- ✅ **Exists:** an API endpoint or service method for the requirement exists. This does not mean that the behaviour was tested end to end.
- ◐ **Partial:** part of the requirement exists; the gap is written in the row.
- ○ **Proposed / not implemented:** no code was found. For a new rule, the team must accept or reject it before work starts.

**4.4.1 Facilities, unit types and prices**

| ID | Requirement | Code |
|---|---|---|
| FR-4-01 | The BOM shall create and edit facilities (name, address, opening hours, contact, photos) and activate or deactivate them. A deactivated facility does not accept new reservations. Existing agreements continue. | ✅ `api/admin/facilities`, `facilities/{id}/status` |
| FR-4-02 | The BOM shall manage the unit type catalog for all facilities. A unit type name is unique. Area, volume and price values are greater than 0. | ✅ `GET api/v1/unit-types`; `AdminController.cs:439` `POST unit-types` and `:451` `PUT unit-types/{id}` |
| FR-4-03 | Only the BOM may create or close a price range (minimum and maximum monthly rent) per unit type. Reject facility rates outside the applicable range (BR-FIN-03). | ✅ `ManagerController.CreatePriceRange`, `ClosePriceRange`, `BusinessOperationsService.UpsertRateAsync`, `FacilityRatesPanel` |
| FR-4-04 | A price change shall apply only to new reservations and to the next renewal. Reservations and agreements that exist keep the amounts already invoiced. | ✅ Reservations store price snapshots (`MonthlyRateSnapshot`, `DepositSnapshot`, `BookingFeeSnapshot`) |
| FR-4-14 | Only the BOM may set or replace facility rates, individually or in bulk, by unit type and effective date: monthly rent, booking fee and deposit. The date shall be today or later. The new rate shall close the rate in effect on that date: its valid-to date becomes the chosen date (valid-to is exclusive). The change shall be done in one transaction. The system shall not change a past rate. The system shall reject the change if a rate already starts on or after the chosen date, or if a reservation that starts on or after that date uses the current rate. If no deposit is entered, deposit = monthly rent × deposit months of the `deposit` policy version in effect on the chosen date (BR-FIN-01). Admin may review rates and ranges across facilities at `/admin/pricing`. Only `/ops/pricing` offers rate editing. | ✅ `PUT api/manager/pricing/rates` with `replaceCurrentRate` and `POST api/manager/pricing/rates/bulk-sync` (BOM only, including v1 and facility-specific aliases); `BusinessOperationsService.UpsertRateAsync`, `CloseCurrentRatesAtAsync` (#157, #151); FE `domain/usecases/facilityRates.js` |

**4.4.2 Rental policies**

| ID | Requirement | Code |
|---|---|---|
| FR-4-05 | Rental policies shall be **versioned per policy type for the whole system**, not per facility. Policy types: `rental_terms`, `deposit`, `cancellation`, `renewal`, `overdue`, `insurance` (applied), and `move_out` (view only, BR-FIN-02, #154). A version is in effect on the dates [valid from, valid to); valid to is exclusive. On a date, exactly one version of a type is in effect. Only BOM may publish or activate versions. Admin may review them. A change publishes a new version from today or a later date. The system closes the version in effect on that date, and removes later versions that no agreement uses. A version is never overwritten. The BOM can bring a scheduled version forward to today. The BOM cannot reopen an ended version; to go back to old values, the BOM publishes a new version with those values. An agreement keeps the version that was in effect when it was created. The BOM sees the version history and the state of each version (scheduled, in effect, ended). | ✅ `GET/POST api/admin/policies`, `PUT policies/{id}/activate` (`AdminController.cs:341-381`); `BusinessOperationsService.CreatePolicyVersionAsync`, `ActivatePolicyVersionAsync`, `ClearTimelineFromAsync` (#27, #145); screens `/ops/policies`, `/admin/policies` |
| FR-4-06 | The system shall check the values of an applied policy type on save and reject a value out of range: deposit 1–3 whole months (#151); renewal invoice lead time 1–14 days before the end date, renewal length 1–12 months, minimum ≤ maximum (#153); cancellation: full refund from 1–60 days' notice, partial refund from 1 day up to the full-refund notice, partial refund 0–100 % (#152, BR-RSV-05); overdue: grace 0–90 days, days to default 1–365, grace ≤ days to default. | ✅ `BusinessOperationsService.ValidateAndNormalizePolicyContent`; limits in `RentalPolicyConstants` and `CancellationRefundPolicy.MaxNoticeDays` |
| FR-4-07 | Cancellation rules before check-in (notice times and refund percentages) shall be one rule for the whole system (BR-RSV-05). The BOM changes them only by publishing a new `cancellation` policy version. The FM cannot change them, and there is no value per facility. | ✅ Values decided on 13/12/2026 (#152). `cancellation` is an applied policy type (`PolicyVersionHelper.AppliedPolicyTypes`) |

**4.4.3 Fees and vouchers**

| ID | Requirement | Code |
|---|---|---|
| FR-4-08 | Only the BOM may change the fee catalog for individual facilities or the entire system, including booking fee, late fee, damage fee, lost key fee, cleaning fee and others. Each fee is flat, percentage or per day. Without an applicable rule the late fee is zero. If configured through the BOM API, the percentage rule is restricted to 150 % of daily rent from day 1 (BR-REN-02). | ✅ `PUT api/admin/pricing/fees`, `PUT api/manager/pricing/fees` (BOM only, Admin read-only); late fee check in `BusinessOperationsService.ValidateFeeConditions` |
| FR-4-09 | Only the BOM may create vouchers and activate or deactivate them. Voucher requirements: code 3–30 characters, unique; fixed amount or percentage of rent with a maximum amount; minimum rental months; facility and unit type it applies to (empty = all); at most 3 conditions; validity dates; total uses and uses per customer. A voucher that does not apply to the selected facility, unit type or period is rejected with a clear message. | ◐ `BusinessOperationsService.CreatePromotionAsync`: unique code, discount type, maximum amount, facility, unit type and minimum-months rules (at most 3), total and per-customer limits, validity dates. Codes are validated at 3–30 characters. `ManagerController.CreatePromotion` and `UpdatePromotionStatus` require BOM on both API versions |
| FR-4-12 | The BOM shall waive the late fee of an overdue agreement in any facility. A reason of 5–400 characters is required. A late fee can be waived once per overdue period. Liquidation still charges the full amount. | ◐ `POST api/admin/delinquent-cases/{agreementId}/waive-late-fee` (`AdminController.cs:475`) and FM delinquency action `waived` exist; once-per-period rule not verified |

**4.4.4 Goods insurance policy (added in version 1.5)**

| ID | Requirement | Code |
|---|---|---|
| FR-4-15 | The BOM shall manage the goods insurance plans as a versioned policy (FR-4-05): plan code and name, monthly premium (0 VND or more), cover cap per agreement, and the cover limit used when the customer declares no goods value (BR-INS-01, BR-INS-02). At least one free plan shall stay active. A change applies to new reservations from its valid-from date. An agreement keeps the plan and cover cap it was created with. A renewal keeps the plan and uses the premium in effect on the renewal date (FR-4-04). | ◐ `GET /api/v1/insurance-plans` reads the active policy. Booking uses this catalog for the selection, estimate and terms. On catalog failure the customer must retry before checkout. |
| FR-4-16 | The BOM shall see all compensation claims of all facilities (read only): facility, agreement, category, status, amount claimed, amount approved, amount paid and payout date (FR-7-12 to FR-7-18). | ◐ `GET api/admin/compensation-claims` (`AdminController.cs:488`) exists; full claim workflow remains pending |
| FR-4-17 | Only BOM may design or expand a facility through the warehouse builder. Physical units are created only on publication. Discarding a draft never deletes physical units. Each zone has 12 fixed slots (3 rows × 4 columns), a shared entrance and the existing 3D models. Empty slots are allowed. A facility may have at most two zones (24 slots total), including draft zones. | /ops/warehouse-builder |
| FR-4-18 | BOM generates a zone from quantities per bookable type only. Fill free positions in row order, preserving published positions. Confirm before replacing existing draft units. Map clicks inspect slots only. A trailing draft zone may be removed. Generation preserves the viewing angle. Preview counts, area and potential full monthly rent. Undo unsaved layout edits using the toolbar or Ctrl+Z. Confirm before discarding the entire facility draft. Warn before leaving with unsaved edits, including browser Back, Forward and sign-out. Confirm before clearing the session. Cancelling preserves the session and current work. Published positions remain fixed until an eligible unit is archived under FR-4-20. | Flow 4 |
| FR-4-19 | Save drafts separately from live inventory. BOM can set a missing facility rate effective today within the applicable range without leaving the editor. Saved rates survive undo and draft removal. Opening pricing from the builder must preserve the selected facility and block editing if that destination is unavailable. Validate slots, active bookable types, effective positive facility rates and concurrent changes before atomic publication. Publish at least one new unit, initially available. Record actor, time, facility and changes in the audit log. Never overwrite published units, reservations, allocations, history or prices. On a revision conflict, stop writes and offer a reload with a read-only comparison of unsaved positions. | Flow 4 |
| FR-4-20 | Manager, Staff and Admin can inspect published zones within their scope. Customer sees the assigned zone and own unit only highlighted. Unpublished slots cannot be booked. Adding a unit or zone shall not move existing units. Hidden units retain their slots, count toward the 24-unit limit and cannot be booked. Reject a 25th unit even before first publication. Report legacy overflow without truncating inventory. Only BOM may explicitly confirm soft deletion of an available unit with no allocation (including cancelled or ended reservations or rentals), status history, inspection, transfer in either direction, support ticket, maintenance order or maintenance task. Recheck revision and history inside the transaction. Retain the archived row and audit the actor, time, facility, original code, type, ID and slot. Free only this position in the publication and saved draft. Never move remaining units. Reusing a slot creates a new ID. Hiding a unit alone does not archive it. | FR-5-04 |

**4.4.5 Revenue monitoring and audit**

| ID | Requirement | Code |
|---|---|---|
| FR-4-10 | Revenue shall be counted on the business date (`Asia/Ho_Chi_Minh`) on which the money was received, from successful payments only. The report shall show these figures separately: (a) rental revenue: rent, insurance premium, and deposit kept as a fee; (b) fee income: late fee, damage fee, cleaning fee and other fees; (c) refunded amount; (d) compensation paid out to customers (FR-7-16); (e) deposit currently held; (f) net revenue = money received − refunds − compensation paid out. A deposit is not revenue until it is kept. A fee deducted from a deposit counts as fee income, but not as new money received, so it is not counted twice. | ◐ #167 · `RevenueReport` separates deposits, VAT, rent, premiums, fees and completed refunds by Vietnam business date. Admin/BOM show monthly and lifetime figures. Facility dashboards use the same calculation. Compensation data is unavailable pending FR-7-16. See [accounting assumptions and tests](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/2026-12-14-dev-sync-revenue.md). |
| FR-4-11 | The BOM shall see a dashboard and reports for all facilities, filtered by facility, unit type and period (month, quarter, year): the figures of FR-4-10, a 12-month trend, occupancy, active and overdue agreements, new reservations and the renewal rate. Occupancy = occupied units ÷ (all units − units in `maintenance` or `out_of_service`). Renewal rate = agreements renewed ÷ (agreements renewed + agreements ended) in the period; it is 0 % when both are 0. Each report can be exported to CSV with the same filters. | ◐ `GET api/admin/dashboard/overview`: total, this-month and last-month payments; unit counts and occupancy per facility. Occupancy = occupied ÷ all units (maintenance not excluded). One CSV export (facility occupancy) is built in the browser (`AdminDashboard.jsx`). The facility and unit type filters apply to revenue. The inclusive date range limits the period total. The 12-month trend ends in the current business month. The FM calendar-year series is independent of the period total. |
| FR-4-13 | Every change to facilities, policies, prices, fees, vouchers and insurance plans shall be written to the audit log with old value, new value, user and time. | ◐ Rates, fees, promotions, facilities and policy versions are logged with old and new values (`BusinessOperationsService.SaveWithAuditAsync`). `PricingConfigController` (price per m², goods categories) saves without an audit entry |

**Report contents (minimum)**

| Report | Dimensions | Measures |
|---|---|---|
| Revenue | facility, unit type, month (business date) | rental revenue, insurance premium, fee income, refunded, compensation paid out, net revenue, deposit held |
| Occupancy | facility, unit type, date | total units, occupied, available, maintenance or out of service, occupancy % (FR-4-11) |
| Rental status | facility, status, month | number of agreements per status, new reservations, renewal rate |
| Overdue | facility | number of cases, amount overdue, late fees, waived |
| Compensation | facility, month, party at fault | claims submitted, approved, rejected; amount claimed, approved, paid out |

---

### 4.5 Flow 5 — Facility Storage and Staff Management (Must have)

**Goal:** the Facility Manager (FM) runs one facility: units, unit assignment, agreements, staff and the task board.
**Actors:** Facility Manager (primary), Facility Staff.
**Preconditions:** the FM is assigned to the facility (FR-8-03). All data is limited to the FM's facilities.

**4.5.1 Dashboard, units and map**

| ID | Requirement | Code |
|---|---|---|
| FR-5-01 | The FM shall see a facility dashboard with real figures only: units by status and occupancy rate (FR-4-11), reservations waiting for a unit, today's tasks (open, in progress, overdue), agreements that end in 7 days or less, overdue agreements, refunds waiting, revenue of the month (FR-4-10). Each figure opens the matching screen. | ◐ `GET api/v1/manager/facilities/{id}/dashboard` returns units by status, occupancy, daily schedule, open and urgent tickets, revenue of the month and outstanding debt (`ManagerFacilityDashboardDto`). The Manager dashboard links to the work board filtered by category or status. Today's open work includes unfinished earlier deadlines (UTC+7). Paid reservations pending check-in are shown separately from unpaid holds. |
| FR-5-02 | At assigned facilities FM may view layouts, edit unit images and notes, toggle listing, manage maintenance under FR-5-03 and change the responsible employee under FR-5-04. FM cannot create or delete units or change the layout through the UI or API, including before first publication and while a draft exists. Code, type, dimensions, price, zone and position are read-only. Only BOM can archive eligible units under FR-4-20. | FR-4-17–20, FR-5-03–04 |
| FR-5-03 | The FM shall use a separate action in the unit detail to switch between `available` and `maintenance` only when no active allocation exists. Entering maintenance requires a reason of 10–500 characters. Show it in the detail opened from the map until maintenance ends and retain it in status history. The system controls `occupied` and `reserved`. See FR-5-19 for future allocations. | ✅ Local Manager API and unit dialog. Future reassignment remains a separate gap. |
| FR-5-04 | The FM shall open one interactive 3D map with status indicators. Selecting a unit or its label opens the unit code, type, image, status, area, monthly rent, notes, next reservation date and, when available, tenant, phone, agreement, rental dates and responsible employee. Closing the detail preserves the view. | ✅ Local ManagerUnitMap, ManagerUnitDialog and WarehouseOrbit. See the shared map rules below. |
| FR-5-18 | The FM shall see a schedule of each unit for a chosen range (1, 3, 6 or 12 months): booked periods (reservation, agreement, transfer) and free periods, from the unit allocations. The FM opens a reservation or agreement from the schedule. | ○ No endpoint returns the allocations of a unit by date |
| FR-5-19 | When the FM sets a unit to `maintenance`, the system shall list the reservations and transfers that are allocated to that unit in the future, so that the FM reassigns them (FR-5-07). Staff shall not hand over a unit in `maintenance`. | ◐ The local Manager API blocks maintenance for active allocations. Listing all affected future bookings and transfers for reassignment remains open. |

**Shared map and responsibility rules (FR-1-04, FR-5-02–04)**

- The [GoBox Core SQL dataset](../database/README.md) defines the inventory. GoBox 1 and GoBox 2 each have 12 listed units in F1-ZA, two of each standard and frozen size S, M and L, for 24 units total. This is the demo baseline. Availability and assignments come from live records.
- Use persisted zone and slot coordinates. Preserve legacy units in their ordinal code/ID order regardless of listing status, 12 per zone. The shared entrance remains on the left beside the middle row. Published zones may be partially filled. Empty slots do not count as inventory.
- The map shall support 360° horizontal rotation, tilt, zoom and reset. Use the six My Units models by type and size. Provide a 2.5D view with quarter turns when selected or when WebGL2 is unavailable. In the builder, empty slots remain selectable in 2.5D and rotating or zooming preserves the selection. Changing the view must preserve unit identity. Legacy `unit_map_positions` coordinates and the floor layout editor do not determine this view. The diagram does not represent surveyed physical locations or determine allocation, access or pricing.
- After successful check-in, default responsibility to the employee assigned to the reservation, falling back to the recorded check-in handler. The FM may select an active staff member assigned to the same facility or restore the default. Store the override on the current allocation only. Return or transfer ends that override. Preserve the original handover record.


**4.5.2 Rates, reservations and agreements**

| ID | Requirement | Code |
|---|---|---|
| FR-5-05 | The FM may view rates for their assigned facility. The FM cannot change rates, price ranges or vouchers (FR-4-03, FR-4-09, FR-4-14). | ✅ `GET api/manager/facilities/{facilityId}/pricing/rates` and BOM-only write authorization |
| FR-5-17 | The FM shall list the facility's reservations of every status (awaiting payment, confirmed, checked in, cancelled, expired, no-show), filter them by status and start date range, search them by code or customer, and open the detail. | ✅ `GET api/manager/facilities/{id}/reservations` with `status`, `search`, `startFrom`, `startTo` (`ManagerController.cs:432`, #62, #143); screen `/manager/reservations` |
| FR-5-06 | The FM shall list the facility's agreements with filters (status, end date, payment status) and sort them by end date. The FM opens the agreement detail (invoices, payments, handovers, tickets). | ✅ `facilities/{id}/agreements`, `agreements/{id}` |
| FR-5-07 | The FM shall assign or reassign a unit to a reservation or agreement. The system offers only units that are free for the whole period. | ✅ `assign-unit`, `reassign-unit` |
| FR-5-08 | The task board and reservation list shall open the same assignment dialog. After assignment, the check-in shall leave the unassigned queue. Unit changes shall use the facility 3D map and allow only available alternatives of the same type. The FM shall see one list of upcoming check-ins, move-outs, renewals and overdue cases with due dates, and assign the inspection for a move-out. The assigned staff member shall perform the inspection. Other staff cannot submit it. Without an assignment, staff cannot create the inspection or start settlement. | ✅ `expiring-cases`, `check-ins`, `assign-inspection` |
| FR-5-20 | The FM shall see the reports of FR-4-11 limited to the facilities assigned to the FM, and export them to CSV. | ◐ `ManagerDashboard.jsx:228` `exportCsv` and facility monthly revenue exist (FR-5-01); full report criteria remain partial |

**4.5.3 Staff**

| ID | Requirement | Code |
|---|---|---|
| FR-5-11 | The FM shall create staff accounts for their own facility only. The system assigns the facility; the FM cannot choose another facility, change roles or create an FM. The FM sets the first password (6 characters or more). | ◐ `staffs` endpoints exist; password minimum 6 (`ManagerUserManagementDtos.cs:32`). The request carries `FacilityId` and `AssignmentRole`; the server-side restriction was not verified |
| FR-5-12 | The staff list shall show name, phone, email, status, number of tasks in progress and number of tasks done this month. The FM can activate or deactivate a staff account. | ◐ List and `staffs/{id}/status` exist. Task counts not verified |
| FR-5-21 | The system shall reject the deactivation of a staff member who holds a task in progress. The FM takes the task back first (FR-5-14). | ○ Not found in `UpdateFacilityStaffStatusAsync` |

**4.5.4 Task board**

| ID | Requirement | Code |
|---|---|---|
| FR-5-09 | The system shall create staff tasks automatically on the facility task board: a check-in task when a reservation is confirmed, a move-out task when a move-out is requested, a support task when a ticket is created. An agreement has at most one open check-in task and one open move-out task. The FM can also create maintenance and other tasks. For each check-in or move-out, the FM shall assign one staff member. Staff cannot assign these tasks to themselves. The assigned employee must perform the work and cannot refuse it or transfer it to another employee. For manual maintenance, the FM must assign active facility staff, a deadline, exactly one location (a unit in this facility or a named common area), a category (door, lock, electrical, cooling, plumbing, fire safety or other) and a specific description (10–500 characters after trimming). The board and staff dashboard and schedule details must show these fields, including after progress updates. Flag missing legacy details without inferring a location. Assignment does not change unit availability. From the work board, an authorized facility manager can cancel an internal maintenance or other task (including legacy entries) in todo, in_progress or blocked state after confirming a nonblank reason (1–500 characters). Exclude work linked to shifts, tickets or maintenance orders and all check-in and move-out workflows. Retain the task, assignee and progress, audit the previous status, reason, actor and timestamp, and remove the cancelled task from manager and staff work lists and counts. Staff cannot cancel internal tasks or reopen cancelled tasks. Completed tasks cannot be cancelled. | ◐ The FM board projects confirmed unassigned check-ins, move-out requests, their pending inspections and open support tickets without creating duplicate staff tasks. Internal maintenance and other work use staff-tasks with internalOnly. Automatic persistent task creation remains separate. Tasks are created by the FM (`staff-tasks`, `tickets/{id}/assign-staff`). The FM assigns a staff member to a check-in reservation (`POST api/v1/manager/reservations/{id}/assign-staff`, #101) |
| FR-5-10 | A task is due at **desk closing time (21:00 by default) of its appointment day**. If that time has passed when the task is created, the task is due at closing time today (before closing) or the next day. A scheduled job marks open and in-progress tasks past their due time as `overdue`. | ◐ The Manager board uses desk closing time for projected deadlines and new internal tasks. Overdue is computed in the view. A support task created through the legacy assignment flow without a due time gets now + 24 hours (`FacilityManagerService.Tickets.cs:640`) |
| FR-5-13 | The FM shall see the facility task board. Staff shall see only their own check-in and move-out tasks. Both roles can search and filter their view by status, type and "my tasks". Urgent support tasks (lock or access, security, goods damage or loss) are shown first. Staff shall see a daily work list for a chosen day (default today). | ◐ The Manager board supports date, type, status and text search with urgent tickets first. The staff task list uses `GET api/staff/tasks`. A dedicated my-tasks filter remains outstanding. |
| FR-5-14 | Only the FM may assign, reassign or withdraw a check-in or move-out task, including one in progress. The assignee must be an active staff member at the same facility. After reassignment the previous assignee loses permission to complete the task. A withdrawn task remains open until the FM assigns it again. Support tickets follow FR-7-04. | ◐ FM assignment and reassignment exist. Withdrawal requires separate verification. |
| FR-5-15 | A check-in or move-out task can be assigned only from 30 days before its due date. Earlier, the system rejects it and shows the date from which it opens. A refund payout task goes to the FM, not to staff (staff do not hold the facility bank account). | ○ |
| FR-5-16 | The system shall not use staff shifts: no shift scheduling, weekly roster or shift check-in/out. Work is managed only through the task board. | Manager and staff shift routes and roster UI removed (#184). The legacy Manager URL opens the task board. Historical shift records are retained. |

---

### 4.6 Flow 6 — Storage Renewal and Overdue Handling (Nice to have)

**Goal:** keep agreements paid and handle the ones that are not.
**Actors:** Storage Customer, Facility Manager, Facility Staff, System (scheduled jobs).

| ID | Requirement | Code |
|---|---|---|
| FR-6-01 | Seven days before the end date, the system shall set the agreement to `expiring_soon` and remind the customer in the app and by email. The FM is also reminded if the customer has not renewed. Each reminder is sent once. | ✅ T-7 step in `StorageLifecycleService.cs`. FM reminder not verified |
| FR-6-02 | The customer shall renew an agreement for 1–12 months. The amount uses the current listed price of the facility and any valid voucher. The system creates a renewal invoice and holds it for 15 minutes (BR-REN-01). | ✅ `RenewAgreementAsync`, `RenewalHoldMinutes` |
| FR-6-03 | When the renewal invoice is paid on or before the end date, the new period continues from the old end date. Once the end date has passed (`expired`, `defaulted`, or `today > EndDate`), the agreement cannot become `active` again or be renewed; the customer must sign a new agreement to rent again. | ✅ Enforced in `RenewAgreementAsync`, `StorageLifecycleService` and `CustomerPaymentService`: an `AUTO-RNW-*` or `AUTO-OVD-*` invoice paid after `EndDate` settles the debt only and does not extend `EndDate` |
| FR-6-04 | Priority renewal ends at the end of (end date − 3 days). After that, the customer can renew only if no other customer has reserved the same unit. Otherwise the system rejects the renewal with a clear message. | ○ |
| FR-6-05 | When an invoice is unpaid after its due date or an agreement passes `EndDate` without move-out completion, the system marks the agreement `overdue`, opens a `DelinquencyCase`, and during the 5-day window (`EndDate` through `EndDate + 4`) auto-creates one daily `SupportTicket` (`category = payment`, `status = open`) with the customer phone number so the FM can assign Staff to call the customer. An open move-out request with a requested date on or before `EndDate` stops the call tickets, the post-`EndDate` overdue invoice, the `defaulted` transition and liquidation. | ✅ Lifecycle job step 3 (`TCK-CALL-*`) |
| FR-6-06 | The system shall add a late fee per day overdue, using the active late fee rule (BR-REN-02). | ✅ `late_fee` rules in the lifecycle job |
| FR-6-07 | When the grace period ends (D+1), the system shall suspend the customer's access credentials until the debt is paid (BR-REN-03). The system does not issue a new PIN for an overdue agreement. | ✅ Step 3 of the lifecycle job & PIN guard |
| FR-6-08 | The FM shall see the delinquency cases of the facility and record actions: reminder sent, customer contacted, payment plan, late fee waived, credential suspended, note. A late fee waiver needs a reason and is allowed once per overdue period. | ◐ `delinquency-cases/{id}/actions`. Once-per-period rule not found |
| FR-6-09 | Staff shall lock the unit of an overdue agreement and record it. | ✅ `LockAgreementAccessAsync` |
| FR-6-10 | When the customer pays the full debt while `overdue`, the case becomes `cured`. If `EndDate >= today`, the agreement returns to `active` (or `expiring_soon`) and PIN access is restored; if `EndDate < today`, the agreement transitions to `expired` (PIN stays suspended; customer schedules move-out to collect goods). `defaulted` agreements never auto-restore. | ✅ `CustomerPaymentService` & `StorageLifecycleService` |
| FR-6-11 | When overdue past the liquidation limit (> 4 days after `EndDate`, `defaulted`) and after overdue notice (`AGREEMENT_OVERDUE`), the FM may liquidate the agreement: forcibly forfeit 100% of the deposit, transfer remaining goods to enterprise ownership/handling, seal the unit (`pending_inspection`), and notify the customer via in-app, SignalR, and email (BR-REN-04). | ✅ `LiquidateAgreementAsync` & `LiquidationEligibilityHelper` (#307) |

---

### 4.7 Flow 7 — Support Request and Issue Handling (Nice to have)

**Goal:** resolve problems with units, locks, access codes, payments and stored items.
**Actors:** Storage Customer, Facility Staff, Facility Manager.

| ID | Requirement | Code |
|---|---|---|
| FR-7-01 | The customer shall create a support ticket for one of their own agreements that is active, overdue or waiting for move-out. General questions go to the hotline. The description has 10–1000 characters; photos can be attached. | ✅ `CreateTicketAsync` validates description length (10–1000) and allowed agreement statuses |
| FR-7-02 | Ticket categories: lock or access problem, security, facility damage, cleaning, goods damage, goods loss, payment, other. Lock, security, goods damage and goods loss are **urgent**. An urgent ticket creates an urgent support task that is shown first to staff. | ○ Categories and urgent task to be confirmed |
| FR-7-03 | Staff and the FM shall create tickets for problems found on site (lost key, broken lock, damaged unit, security incident, problem at check-in). | ✅ `facilities/{id}/tickets`, `CreateCheckInIncidentTicketAsync` |
| FR-7-04 | The FM shall assign a ticket to a staff member. Staff may also take an open ticket of their facility. | ✅ `tickets/{id}/assign-staff`, `AssignTicketToMeAsync` |
| FR-7-05 | Customers and authorized facility managers shall exchange public replies in the ticket. Show the original description as a quotation and keep the conversation beside ticket details on wide screens. Messages are limited to 255 characters. Internal notes shall be excluded from customer responses and views. The customer is notified of each reply. | Public replies and internal note isolation verified locally. Open conversations refresh periodically. Separate notification delivery remains unverified. |
| FR-7-06 | Only the staff member who holds the ticket can resolve it. A resolution note (up to 1000 characters) is required. The task and the ticket are closed in one transaction and logged. | ◐ `ResolveTicketAsync` exists. Holder check and required note not verified |
| FR-7-07 | For a lock or access ticket, staff shall issue a new 6-digit PIN that is not in use. This is not allowed for an overdue agreement (FR-6-07). | ○ |
| FR-7-08 | If the unit needs repair, staff shall create a maintenance order and set the unit to `maintenance`. | ✅ `CreateMaintenanceOrderAsync` |
| FR-7-09 | If the unit cannot be used and the customer did not cause it, the FM shall move the customer to an equivalent unit at no cost. | ◐ `reassign-unit` exists. "No cost" rule not verified |
| FR-7-10 | If the customer caused the problem (damage, lost key, extra cleaning), staff shall propose a charge with evidence. The FM approves, changes or rejects it. An approved charge is added to an invoice or deducted from the deposit at move-out. | ✅ `ProposeTicketChargeAsync`, `charge-proposals/{id}/decide` |
| FR-7-11 | When a ticket is resolved, the customer confirms it ("Fixed") and rates the service (1–5 stars); the ticket is closed. If the customer answers "Not fixed", a reason is required and the ticket opens again with a new task. If the customer does not answer in 3 days, the system closes the ticket. | ◐ `ConfirmAndRateTicketAsync` exists. Reopen and auto-close not found |

**Damaged or lost goods: compensation claims (added in version 1.5).** Business rules BR-INS-01 to BR-INS-06. None of these rows is implemented; they are planned after the demo.

| ID | Requirement | Code |
|---|---|---|
| FR-7-12 | The customer shall report damaged or lost goods with a support ticket of category goods damage or goods loss (urgent, FR-7-02), for an own agreement that is active, overdue or waiting for move-out. The claim shall contain: the list of items and their value (10–2000 characters), the amount claimed (more than 0 VND), the date the problem was found (inside the rental period, not in the future), and for damage at least 1 photo (at most 10). The system shall create a compensation claim in status `submitted`, linked to the ticket, and an urgent support task. | ○ Not implemented. Ticket categories are `unit`, `access`, `payment`, `stored_item`, `maintenance`, `other` (`TicketConstants.cs:25`); no claim entity |
| FR-7-13 | The staff member who holds the claim task shall inspect the unit on site with the customer and record a report (10 characters or more), at least 1 photo, and a first view of the cause: customer, facility, force majeure, or unknown. The claim becomes `inspected`. The ticket stays open for the FM. | ○ Not implemented |
| FR-7-14 | The FM of the facility shall assess an `inspected` claim. The FM compares the customer's photos, the inspection photos and the check-in handover photos (FR-2-07, FR-2-08). The FM sets the party at fault (customer, facility or force majeure), the assessed value (not more than the amount claimed), the damage percent (loss = 100 %), the days the unit could not be used (0–90) and a conclusion for the customer (10–1000 characters). The system calculates the compensation by BR-INS-03 and shows it before the FM confirms. The claim becomes `approved`, or `rejected` when the amount is 0. | ○ Not implemented. Check-in handover photos are not taken now (D15) |
| FR-7-15 | When the facility is at fault, the customer may end the agreement. The move-out then has no early-termination charge, and the system refunds the rent of the unused days (BR-INS-04). | ○ Not implemented |
| FR-7-16 | The FM shall record the payout of an approved claim: a bank transfer with the transfer reference and a proof image, or cash with the customer's signed receipt. The system shall reject a payout without evidence. The claim becomes `paid` and the ticket `resolved`. The payout is recorded as a compensation payment for the revenue report (FR-4-10). If the agreement is in move-out settlement, the compensation is paid in the settlement (FR-3-13) and not as a separate payout. | ○ Not implemented |
| FR-7-17 | The customer shall see the claim status and amounts in the ticket. If the claim is rejected, the customer may ask once for a new inspection; the claim goes back to `submitted`. A paid claim cannot be opened again (BR-INS-05). | ○ Not implemented |
| FR-7-18 | A claim in status `submitted` shall block the move-out inspection of the same agreement until staff complete the on-site inspection (FR-7-13), so that the evidence stays in the unit. | ○ Not implemented |

---

### 4.8 System administration

| ID | Requirement |
|---|---|
| FR-8-01 | The Admin shall list, search, create, lock and unlock user accounts. |
| FR-8-02 | The Admin shall assign one or more roles to a user: Storage Customer, Facility Staff, Facility Manager, Business Operations Manager, System Administrator. |
| FR-8-03 | The Admin shall assign Facility Staff and Facility Managers to one or more facilities. This assignment defines which facility data they can see and change. |
| FR-8-04 | The server shall check each request against section 10. Customers access their own records. Staff and FM operations require facility assignment. BOM manages business rules and monitors results across facilities. Admin manages accounts and audits and has read-only business oversight. Roles are additive (FR-8-02). A second role never expands the facility scope of an FM operation. |
| FR-8-04a | Direct links, aliases and post-login redirects shall require the corresponding portal role. Only Staff may open `/staff/*`, FM `/manager/*`, BOM `/ops/*` and Admin `/admin/*`. Redirect other authenticated users to their authorized dashboard. FM may still call shared Staff APIs where section 10 permits the operation. |
| FR-8-04b | Both versioned and legacy APIs shall deny authenticated users without the required role (403). An API prefix alone grants no permissions. In particular, BOM may change prices and vouchers through designated manager routes. Admin may review prices, fees and policies through admin routes but cannot change them without the BOM role. |
| FR-8-05 | The Admin shall view login history (user, time, IP, device, result) and activity (audit) logs with filters by user, action, entity and date. |
| FR-8-06 | A locked account shall not be able to log in, and its existing sessions shall be rejected. |

---

## 5. Business rules

Values in **bold** are the current defaults. Rules marked "policy" must be editable by the Business Operations Manager (FR-4-05); the others are fixed rules of the system.

| ID | Rule | Default value | Type |
|---|---|---|---|
| BR-RSV-01 | A new reservation holds the unit until payment. If unpaid when the hold ends, the reservation expires and the unit is released. | **15 minutes** | policy |
| BR-RSV-02 | Rental period per reservation. | **1–12 months** | policy |
| BR-RSV-03 | A unit cannot have two active allocations (reservation hold, rental, transfer) with overlapping dates. | — | fixed |
| BR-RSV-04 | Access credentials (PIN, gate QR) are issued only after the check-in handover is confirmed. | — | fixed |
| BR-RSV-05 | Cancellation and no-show: refund of paid amounts depends on notice time before the start date. The deposit and paid goods insurance premium are refunded in full before check-in (BR-INS-06). The rent (with its VAT) is refunded by notice tier. The booking fee (with its VAT) is not refunded. | **≥ 3 days before the start date: 100 % of rent; 1–2 days: 50 %; the start date: 0 %** | policy |
| BR-FIN-01 | Deposit = monthly rent × deposit months, unless the facility price sets a specific deposit. First invoice = first period rent + deposit + booking fee − discount + tax. | **1 month** | policy |
| BR-FIN-02 | Deposit refund at move-out = deposit − unpaid rent − approved charges. Negative result → invoice for the difference, payable under FR-3-13a. Refund is paid only after manager approval. | — | fixed |
| BR-FIN-03 | Facility monthly rent must lie inside the price range set by the BOM for that unit type. | — | fixed |
| BR-FIN-04 | Promotion: percentage (≤ 100%) or fixed amount; validity dates; total usage limit and per-customer limit; at most 3 conditions; one promotion per invoice. | — | fixed |
| BR-FIN-05 | A bank notification is matched to an invoice by transfer reference and amount. The same notification processed twice must not create two payments. | — | fixed |
| BR-REN-01 | Renewal length and payment hold. | **1–12 months, 15-minute hold** | policy |
| BR-REN-02 | Late fee per day overdue, as a percentage of the daily rent. | **0 VND without an applicable rule**. Only the lifecycle service applies configured fees. SQL must not add a separate charge. | policy |
| BR-REN-03 | Access is suspended from 00:00 on the day after an unpaid invoice is due, and restored automatically when paid. | **next day** | policy |
| BR-REN-04 | An agreement can be liquidated only when past the liquidation threshold after `EndDate` (`defaulted`), after overdue notices to the customer. During `EndDate` + 4 days (5-day window), Staff calls the customer via daily Support Tickets assigned by FM. More than 4 days past `EndDate` (`D+5+`) moves the agreement to `defaulted` and the delinquency case to `termination_started`; 100% of the deposit and remaining goods belong to the enterprise upon liquidation. An open move-out request with a requested date on or before `EndDate` stops the call tickets, the post-`EndDate` overdue invoice, the `defaulted` transition and liquidation. | **4 days after `EndDate`** (grace 0 days, 5-day call window) | policy |
| BR-ACC-01 | PIN: 6 digits; sequential PINs (e.g. 123456, 654321) are rejected; after 5 wrong PINs, PIN change/unlock is locked for 15 minutes. | **5 tries / 15 min** | fixed |
| BR-ACC-02 | Gate QR token lifetime. | **120 seconds** | fixed |
| BR-TRF-01 | Maximum transfers per agreement. | **2** | policy |
| BR-TRF-02 | Transfer to another facility adds a cleaning fee. | **50,000 VND** | policy |
| BR-TRF-03 | During a transfer the old unit stays allocated to the customer until its move-out handover is confirmed; payment alone does not release it. Transit time between units is limited. | **max 7 days** | fixed |
| BR-TRF-04 | An unpaid transfer request expires; it can be rescheduled at most twice and not later than 24 h before the move date. | **15 min hold, 2 reschedules, 24 h** | policy |
| BR-TRF-05 | A downgrade gives a voucher instead of a cash refund for the price difference. | **10 %, max 200,000 VND, valid 90 days** | policy |
| BR-OPS-01 | Desk hours of a facility: check-in, move-out inspection and support tasks are due at desk closing time. Customers with an active agreement access their unit at any time; overdue agreements are blocked (BR-REN-03). | desk **07:00–21:00** | policy |
| BR-OPS-02 | Every handover (check-in, check-out, transfer) needs an inspection with condition and photos, confirmed by staff. | — | fixed |
| BR-OPS-03 | Staff and Facility Managers can act only on facilities they are assigned to. | — | fixed |
| BR-INS-01 | Goods insurance plans (FR-1-14, FR-4-15). Each plan has a monthly premium and a cover cap per agreement. The free plan is the default. **Not implemented.** | proposed, to confirm: **Basic** 0 VND, cap 20,000,000 VND; **Advanced** 50,000 VND/month, cap 200,000,000 VND; **Premium** 120,000 VND/month, cap 500,000,000 VND | policy |
| BR-INS-02 | Cover cap of a booking = the lower of the declared goods value and the plan cap. If the customer declares no value, the cap is the default limit. **Not implemented.** | proposed: default limit **5,000,000 VND** | policy |
| BR-INS-03 | Compensation (FR-7-14). Damage value = assessed value × damage percent. **Facility at fault:** damage value up to the cover cap + a penalty of 1 month's rent of the agreement + refund of the rent for the days the unit could not be used (monthly rent ÷ 30 × days). **Force majeure:** damage value up to the cover cap only with a paid plan, + rent refund for the days the unit could not be used; no penalty. **Customer at fault:** 0. The FM must choose one party before approval. **Not implemented.** | — | fixed |
| BR-INS-04 | When the facility is at fault, the customer may end the agreement without an early-termination charge. As an exception to the rule that early move-out does not refund unused rent (D17), the rent of the days after the move-out date is refunded (monthly rent ÷ 30 × days). The deposit follows BR-FIN-02. **Not implemented.** | — | fixed |
| BR-INS-05 | No double compensation. Compensation is never a multiple of the goods value. The approved amount is not more than the amount claimed and not more than the cover cap. One claim covers one incident; an item that was paid cannot be claimed again. A paid claim is not added again to the move-out settlement. Days refunded as unusable (BR-INS-03) are not refunded again at termination (BR-INS-04). **Not implemented.** | — | fixed |
| BR-INS-06 | Premium = monthly premium × months, charged with the first invoice and with each renewal invoice. Refund the full paid premium for a cancellation or no-show before actual check-in, including the start date. Once checked in, the premium is non-refundable, including early move-out. The premium is rental revenue (FR-4-10) but is excluded from the cancellation rent tiers and the VAT allocation base. | Check-in determines eligibility | fixed |

#### GoBox booking demo profile · 14/12/2026

This profile takes precedence for the Customer booking demo only. Version 1.5 above describes the proposals on dev (fed5983). The proposed production amounts remain unapproved.

| Plan | Premium per month | Maximum goods value per agreement |
|---|---:|---:|
| Basic (default) | 0 VND | 100,000 VND |
| Advanced | 2,000 VND | 500,000 VND |
| Premium | 5,000 VND | 1,000,000 VND |

- FR-1-14, BR-INS-01/02. The web customer shall declare a positive whole VND amount and supply 1–5 receipts. Disable plans below the declaration, suggest the least expensive eligible plan and require the customer to choose. Above 1,000,000 VND no plan qualifies. No undeclared-value fallback applies. The estimated goods cap is the lower of confirmed value and plan limit.
- FR-1-15, BR-FIN-01, BR-INS-06. The first invoice shall include first-period rent after discounts, deposit, booking fee, applicable tax and the premium for all selected months (1, 3, 6 or 12). The rental discounts are 0%, 5%, 10% and 15% respectively. Do not collect the entire term rent upfront.
- Before review the customer shall separately confirm the goods declaration and accept the rental and insurance terms in the dialog. Closing without accepting shall preserve prior consent. The dialog shall show a read-only quote when available. The checkout quote remains authoritative.
- #181. The cancellation preview itemizes the insurance refund separately. The refund submitted for approval uses the same calculation and cannot exceed the remaining refundable payment. Use service metadata and the original booking terms for legacy invoices. Automatic compensation and renewal pricing remain separate work.
- Customer terms sections 1–10 map to BR-FIN-01/04/05, BR-RSV-05, BR-RSV-04 and BR-OPS-02, BR-ACC and BR-TRF, BR-INS and FR-7-12–18, BR-REN-01, BR-FIN-02, BR-REN-02–04, refund approval and FR-1-14 respectively. No QueenKho hourly cancellation schedule, forced warehouse transfer or automatic refund confirmation applies.


---

## 6. State models

### 6.1 Storage unit

```mermaid
stateDiagram-v2
    [*] --> available
    available --> reserved: reservation hold
    reserved --> available: hold expired / cancelled
    reserved --> occupied: check-in handover
    occupied --> pending_inspection: move-out requested
    pending_inspection --> cleaning: inspection passed
    pending_inspection --> damaged: damage found
    damaged --> maintenance
    cleaning --> available: cleaning done
    maintenance --> available: repair done
    available --> maintenance
    available --> out_of_service
    out_of_service --> available
```

> **Gap:** the diagram above is the required behaviour. The current guard (`DomainStateMachine.CanTransition(UnitStatus, …)`) is much looser: almost any status can move to almost any other (e.g. `occupied → available` directly, skipping inspection). See [section 11](#11-traceability-and-implementation-status).

#### Storage unit status definitions (FB15, FB16)

| Status (`code`) | Vietnamese UI label | Operational meaning | Bookable / Assignable |
|---|---|---|---|
| `available` | Khả dụng / Trống | Unit is clean, inspected, and ready for reservation or immediate assignment. | Yes |
| `reserved` | Giữ chỗ | Unit is temporarily held (`awaiting_deposit`) or assigned to a paid `confirmed` reservation awaiting check-in. | No (allocated) |
| `occupied` | Đang thuê | Customer has completed check-in handover and currently holds active access to the unit. | No |
| `pending_inspection` | Chờ nghiệm thu | Customer requested move-out; waiting for assigned Staff to inspect unit condition and record any damage. | No |
| `cleaning` | Đang dọn | Inspection passed; unit is being cleaned before returning to `available`. | No |
| `damaged` | Hư hỏng | Inspection found damage; awaits repair / maintenance ticket before returning to service. | No |
| `maintenance` | Bảo trì | Unit is undergoing repair or scheduled facility maintenance (`under_maintenance` mapped equivalently). | No |
| `out_of_service` | Ngừng phục vụ | Unit is permanently or indefinitely taken out of rental inventory by management. | No |

### 6.2 Reservation

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> awaiting_deposit: created (15-min hold)
    pending --> confirmed
    pending --> cancelled
    pending --> expired
    awaiting_deposit --> confirmed: paid
    awaiting_deposit --> expired: hold ended
    awaiting_deposit --> cancelled: customer cancels
    confirmed --> checked_in: handover done
    confirmed --> converted
    confirmed --> cancelled: customer cancels
    confirmed --> expired
    confirmed --> no_show: did not come
    checked_in --> converted: agreement active
    checked_in --> completed
    converted --> completed: agreement ended
```

### 6.3 Rental agreement

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> scheduled
    draft --> active
    [*] --> scheduled: reservation paid
    scheduled --> active: check-in handover
    scheduled --> cancelled
    active --> expiring_soon: near end date
    active --> extended: renewed
    expiring_soon --> active
    expiring_soon --> extended: renewed
    extended --> expiring_soon
    active --> overdue: unpaid invoice
    expiring_soon --> overdue: unpaid after due date
    overdue --> active: debt paid on or before end date
    overdue --> expired: debt paid after end date
    overdue --> defaulted: > 4 days past end date (BR-REN-04)
    defaulted --> terminated: liquidation (100% deposit & goods to enterprise)
    overdue --> terminated
    active --> move_out_scheduled: move-out requested
    expiring_soon --> move_out_scheduled
    overdue --> move_out_scheduled
    expired --> move_out_scheduled: move-out after debt settled
    move_out_scheduled --> checkout_pending: unit inspected
    checkout_pending --> completed: settlement done
    active --> expired: end date passed
    expired --> completed
    terminated --> completed
    defaulted --> completed
    completed --> closed
```

`expired`, `terminated`, `defaulted` and `checkout_pending` can also go straight to `closed`.

### 6.4 Support ticket

```mermaid
stateDiagram-v2
    [*] --> open
    open --> assigned
    open --> pending_manager_review
    pending_manager_review --> assigned
    assigned --> in_progress
    in_progress --> waiting_for_customer
    in_progress --> waiting_for_maintenance
    in_progress --> severe_need_relocation
    in_progress --> assessed: damage/charge assessed
    waiting_for_maintenance --> assessed
    assessed --> in_progress
    assessed --> resolved
    waiting_for_customer --> in_progress
    waiting_for_maintenance --> in_progress
    severe_need_relocation --> resolved: customer moved
    in_progress --> resolved
    resolved --> closed: customer confirms & rates
    resolved --> in_progress: reopened
    open --> cancelled
```

Other status sets: **invoice** `draft, open, partially_paid, paid, overdue, voided`; **payment** `initiated, pending, succeeded, failed, cancelled, partially_refunded, refunded`; **refund** `requested, pending, approved, pending_manager_payout, pending_counter_payout, processing, succeeded, completed, failed, rejected`; **move-out** `requested, scheduled, in_progress, inspection_pending, settlement_pending, completed, cancelled`; **transfer** `pending, approved, pending_payment, paid, scheduled, moved_out_in_transit, completed, rejected, cancelled, cancelled_overdue_move_out`; **delinquency case** `grace, delinquent, cured, waived, termination_started`.

---

## 7. Data requirements

Main entities (the code has 62 entity classes across 61 core tables, see [DB_SCHEMA.md](DB_SCHEMA.md); `AuthorizedAccessMember` is left over from the removed unit-sharing feature and is not used by any requirement):

| Group | Entities |
|---|---|
| Identity & security | User, Role, UserRole, CustomerProfile, EmployeeProfile, StaffFacilityAssignment, LoginHistory, AuditLog |
| Facility & units | Facility, FacilityArea, UnitType, StorageUnit, UnitMapPosition, UnitStatusHistory, AccessPoint |
| Pricing & policy | FacilityRate, PriceRange, PricingConfig, FeeRule, PolicyVersion, Promotion, PromotionRule, PromotionRedemption |
| Rental | Reservation, UnitAllocation, Appointment, RentalAgreement, RentalRenewal, UnitTransferRequest, MoveOutRequest, StoredItem |
| Handover & access | HandoverRecord, Inspection, InspectionItem, IdentityVerification, AccessCredential, AccessEvent |
| Billing | Invoice, InvoiceLine, Payment, PaymentAllocation, Refund, RefundApproval |
| Overdue | DelinquencyCase, DelinquencyAction |
| Support & maintenance | SupportTicket, TicketMessage, TicketAttachment, TicketAssignment, TicketChargeProposal, TicketChargeApproval, MaintenanceWorkOrder, ServiceRating |
| Staff | StaffTask (StaffShift and ShiftAssignment exist in the code but are not used by the requirements, FR-5-16) |
| Integration | Notification, IntegrationEvent |
| Planned (not in code, BR-INS) | CompensationClaim (claim, on-site inspection, decision, payout evidence); insurance plan, monthly premium, declared value and cover cap on Reservation and RentalAgreement; insurance plans as an `insurance` policy type |

Data rules:
- Money: VND, exact decimal with 2 decimal places (`numeric(14,2)` or `decimal(18,2)` in `database/*.sql`, NFR-21). Dimensions: `decimal` with at least 2 decimal places, explicit precision.
- Dates stored in UTC; displayed in `Asia/Ho_Chi_Minh`.
- Financial records (invoices, payments, refunds, handovers, inspections) are never deleted; corrections are made by new records (void, refund, adjustment).
- Personal data (CCCD, phone, address) is visible only to the customer, staff/FM of the facility where the customer rents, and the Admin.

---

## 8. External interface requirements

### 8.1 User interfaces
- Public pages: home, facility catalog, unit detail, login/register.
- Customer portal: reservations, my units (shared location map, credentials, items, invoices, transfer, move-out), renewals, support tickets, profile.
- Staff portal: task board and daily work list, reservation lookup/QR scan, handover, units, move-out inspections, tickets, refunds queue.
- Facility Manager portal: dashboard, interactive unit map and unit details, prices and promotions (facility scope), agreements, transfers, charge and refund approvals, delinquency, staff and the task board.
- Business Operations Manager portal: facilities, 3D zone builder, policies, price ranges, fees, promotions, system dashboard, reports and export.
- Admin portal: users, roles, facility assignments, login history, audit logs and read-only business oversight.
- Layouts must work on screens from 360 px (phone) to desktop.

### 8.2 Software interfaces

| System | Purpose | Interface |
|---|---|---|
| SePay | Confirm incoming bank transfers | HTTPS webhook to `/api/v1/webhooks/...`, authenticated by API key |
| VietQR | Generate payment QR images | Image URL with bank, account, amount, reference |
| Google Identity | Sign-in with Google | OAuth ID token verification |
| SMTP server | OTP and notification emails | SMTP (MailKit) |

### 8.3 Communication interfaces
- REST/JSON over HTTPS; JWT bearer token in the `Authorization` header.
- SignalR (WebSocket) for real-time notifications.

---

## 9. Non-functional requirements

Each NFR has a measurable criterion and a status checked on `dev` (`1cba986`, 19/12/2026; baseline NFRs checked 14/12/2026 on `206fe44`): **met** (evidence found in code or CI), **partly** (part of the criterion is met; the gap is written), **not met** (code contradicts the criterion or nothing was found), **not verified** (the criterion needs a measurement or a check on the deployed system that was not done). IDs NFR-01 to NFR-12 keep their earlier topic, because other documents refer to them; NFR-13 to NFR-29 are new in version 1.5.

### 9.1 Security

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-03 | Passwords shall be stored only as BCrypt hashes. A new password shall have 6 characters or more. No plain-text password is stored or logged. | **Met.** `AuthService.LoginAsync` (BCrypt verify); `RegisterRequest.cs:16`, `ChangePasswordRequest.cs:11` (minimum 6) |
| NFR-13 | Access tokens shall be signed JWTs with a secret of 32 characters or more, a lifetime of 8 hours or less, and no clock skew. The server shall refuse to start with a shorter secret. | **Met.** `Program.cs:236-252` (secret check, `ValidateLifetime`, `ClockSkew = TimeSpan.Zero`); `appsettings.example.json` `AccessTokenMinutes` 480 |
| NFR-04 | The server shall check the role **and** the facility scope on every endpoint; hiding a button is not enough. A customer who calls the API with another customer's ID shall get 403 or 404. Staff and FM requests for a facility they are not assigned to shall get 403. A request with the token of a locked account shall be refused within 1 minute of the lock (FR-8-06). | **Met.** Role attributes on every controller; facility checks (`EnsureFacilityAccessAsync`, `ValidateFacilityAccessAsync`); `Program.cs:246-266` `JwtBearerEvents.OnTokenValidated` checks `users.status` on every request; `AuthService.cs:82-91` blocks `locked`/`disabled` logins; test `OperationsAuthorizationTests.cs` (automated HTTP test for locked-user 401 still pending) |
| NFR-14 | Email OTP: 6 digits, valid 10 minutes, resend after 60 seconds or more, at most 5 requests per hour, and after 5 wrong codes the OTP is locked for 15 minutes. Unit PIN: BR-ACC-01 (5 wrong PINs → 15-minute lock). | **Met.** `OtpSettings.cs` defaults; `RentalPolicyConstants.DefaultMaxFailedPinAttempts` 5, `DefaultPinLockoutDurationMinutes` 15; test `OtpAntiSpamTests.cs` |
| NFR-15 | After 5 failed password logins for one account within 15 minutes, the system shall refuse further logins for that account for 15 minutes, and record each attempt (FR-C-07). | **Not met.** `AuthService.LoginAsync` records failed attempts in `LoginHistory` but does not limit them; no rate limiter in `Program.cs` |
| NFR-16 | The frontend bundle shall contain no secret. Only public values are allowed: API URL, Google client ID, map embed key, app name. Bank account data for QR payment comes from the backend. Real `appsettings.json` and `.env` files are not in the repository. | **Met.** `import.meta.env` uses `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_MAPS_EMBED_API_KEY`, `VITE_APP_NAME`, `VITE_DEFAULT_CURRENCY`, `VITE_API_TIMEOUT_MS`; `constants/sepayConfig.js` has no default account (#107). Note: the access token is kept in `localStorage`, so an XSS bug could read it |
| NFR-17 | In production, all browser and API traffic shall use HTTPS. Plain HTTP requests shall be redirected or refused. Every API response shall carry the headers `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy`. | **Partly.** Security headers: `SecurityHeadersMiddleware.cs`. HTTPS depends on the hosting platform (no deployment since 18/12/2026: the team runs the product on local machines only); the app has no `UseHttpsRedirection` or `UseHsts`, and `RequireHttpsMetadata = false` (`Program.cs:241`). The deployed host was not checked |
| NFR-18 | The payment webhook shall reject a request without the correct SePay API key with 401, and compare keys in constant time. | **Met.** `WebhooksV1Controller.cs:30-70` (`CryptographicOperations.FixedTimeEquals`) |
| NFR-19 | CORS shall allow only the configured frontend origins (production, staging, local development). | **Partly.** `Program.cs:168-190` also allows any `*.vercel.app` origin with credentials when origins are configured |

### 9.2 Privacy

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-10 | Personal data (CCCD number, phone, address) shall be visible only to the customer, the staff and FM of a facility where the customer has a reservation or agreement, and the Admin. The system shall not store images of identity documents; check-in stores the verification method and result only. Processing follows Vietnam Decree 13/2023 on personal data protection. | **Partly.** `IdentityVerification` stores method, result and a document fingerprint, no image. `CustomerProfile.IdentityNumber` is stored in plain text. Masking in API responses and the scope check for customer data were not verified |
| NFR-20 | Uploaded files (goods photos, ticket photos, inspection evidence, claim evidence) shall be served only to logged-in users who may see the related record. A file URL alone shall not give access. | **Met.** `MediaController.cs:109-144` (`GET /uploads/{*filePath}`) returns 401 for unauthenticated users and 403 via `CanAccessUploadAsync` when unauthorized (`Program.cs` no longer calls `UseStaticFiles`); tested in `MediaAccessTests.cs:39, 158, 214`. Only catalog unit images are public |

### 9.3 Data integrity

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-21 | Money shall be in VND, stored as an exact decimal with 2 decimal places, and calculated with decimal types (no floating point). Screens show whole dong with thousands separators. | **Met** for storage and calculation: money columns are `numeric(14, 2)` or `decimal(18,2)` in `database/*.sql`; services use C# `decimal`. Display: see NFR-12 |
| NFR-02 | The same payment notification processed twice shall create one payment only (BR-FIN-05). Two customers who reserve the last unit at the same time: exactly one succeeds (BR-RSV-03). | **Partly.** Webhook: duplicate check `CustomerPaymentService.IsDuplicateEventAsync` (`CustomerPaymentService.cs:327`, SHA-256 key, #10). Unit overlap: check in `CustomerReservationService` and SQL triggers. No concurrent test of the last-unit case was found |
| NFR-22 | A money or policy operation shall save all its rows or none: payment confirmation, refund, rate replacement (FR-4-14), policy version change (FR-4-05). | **Met.** `BeginTransactionAsync` in `CustomerPaymentService.cs:376, 1137, 1204`, `BusinessOperationsService.UpsertRateAsync`, `CreatePolicyVersionAsync`, `ActivatePolicyVersionAsync` |
| NFR-05 | Every change to prices, fees, vouchers, facilities, policy versions, roles and unit status shall be written to the audit log with user, time, old value and new value. Audit entries shall be kept 1 year or more and shall not be editable from the application. | **Partly.** `BusinessOperationsService.SaveWithAuditAsync` and `ClearTimelineFromAsync` log rates, fees, promotions, facilities and policy versions. `PricingConfigController` writes without audit. Retention is not defined |
| NFR-08 | Database constraints (FK, CHECK, UNIQUE, no-overlap triggers) shall protect core rules. Every schema change shall be a versioned script or EF Core migration in the repository; no change by hand. | **Partly.** EF baseline `20261117111419_InitialCleanBaseline.cs`; scripts in `database/`; overlap trigger error 51004 handled in `BusinessOperationsService.SavePolicyTimelineAsync`. Scripts in `database/` are named but not numbered |

### 9.4 Performance

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-01 | At demo scale (10 facilities or fewer, 1,000 units or fewer, 20 concurrent users), on the staging server: 95 % of catalog, availability and quote requests (`api/v1/facilities`, `units/available`, `pricing/quote`) respond in 500 ms or less; 95 % of list endpoints of the staff, FM and BOM portals respond in 1 second or less. | **Not verified.** No load test or measurement was found |
| NFR-23 | The catalog page and the booking page shall be usable within 3 seconds on a 4G mobile connection (Chrome DevTools "Fast 4G" profile). | **Not verified** |

### 9.5 Availability and reliability

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-06 | Background jobs (hold expiry, lifecycle: renewal, overdue, late fee, suspension; transfer expiry) shall run every 60 seconds or less (transfer expiry: every few minutes), be safe to run again, and do missed work at the next run after a restart. An error in one run shall be logged and shall not stop the next run. | **Met** for the loop and error handling: `StorageLifecycleBackgroundService.cs:39-61`, `ReservationHoldExpiryWorker.cs:24-45`, `TransferExpiryWorker.cs:35-56`. Idempotency of late fees tested (`Phase3Group2Flow3And6Tests.cs:308`). No alert when a job fails again and again |
| NFR-07 | Production shall be up 99 % of desk hours per month. The database shall be backed up daily, and a restore shall be tested once before the release. | **Not verified.** Depends on a hosting plan (no deployment since 18/12/2026: the team runs the product on local machines only) |
| NFR-24 | The API shall expose a health endpoint that returns 200 when the API and the database are reachable, for the hosting platform's checks. | **Met.** `Program.cs:133-134` (`AddHealthChecks().AddCheck<DatabaseHealthCheck>`) and `:355` (`MapHealthChecks("/health")`) check DB connectivity via `CanConnectAsync` |
| NFR-25 | A failed notification email shall not roll back the business operation that sent it (payment, check-in, refund). The failure is logged. | **Not verified.** `EmailService` logs and rethrows on failure (`EmailService.cs:122`); callers were not checked |

### 9.6 Usability

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-09 | A customer shall reserve and pay in 5 screens or fewer, and see the PIN in 2 clicks or fewer after login. Error messages shall say what is wrong and what to do, in the UI language. | **Not verified** |
| NFR-12 | The UI shall be available in Vietnamese and English, with a switch on every portal. Money: VND with thousands separators, no decimals. Dates: dd/MM/yyyy. Times: `Asia/Ho_Chi_Minh`. | **Partly.** Language switch `LanguageContext.jsx:46`; `Intl` formats in `AdminDashboard.jsx`. Not every screen is translated (for example the CSV headers in `AdminDashboard.jsx` are English only) |
| NFR-26 | Customer and staff screens shall work at 360 px width without horizontal scrolling, and buttons shall be 40 px high or more. | **Not verified** |

### 9.7 Maintainability and testability

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-11 | Every pull request to `dev` shall run the backend build and tests (except categories `Quarantine` and `LiveSql`) and the frontend lint, unit tests and build. A pull request with a failed check shall not be merged. | **Met.** `.github/workflows/backend-ci.yml:57-63`, `.github/workflows/frontend-ci.yml:35-41`; branch rules in `WORKFLOW.md` 4.1 |
| NFR-27 | An end-to-end (Playwright) suite shall cover the happy path of Flows 1–5 and shall pass before each release to `main`. | **Partly.** `frontend/e2e/` covers login and Flow 1 booking and payment only; it does not run in CI |

### 9.8 Compatibility

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-28 | The web app shall work in the two latest versions of Chrome, Edge, Firefox and Safari on desktop, and in Chrome on Android and Safari on iOS. Staff QR scanning (if kept) needs camera access. | **Not verified.** The Playwright configuration tests Desktop Chrome only (`frontend/playwright.config.js:23`) |

### 9.9 Legal and regional

| ID | Requirement and measurable criterion | Status and evidence |
|---|---|---|
| NFR-29 | Business dates (hold expiry day, start date, due date, overdue days, cancellation notice days, policy and rate validity, report months) shall use the calendar of `Asia/Ho_Chi_Minh` (UTC+7), not UTC. Timestamps are stored in UTC. | **Partly.** `PolicyVersionHelper.GetBusinessToday` is used in the booking, payment, rental, check-in and operations services (#149). `AdminManagementService.GetDashboardOverviewAsync` still starts months at 00:00 UTC (`AdminManagementService.cs:1037-1038`) |

---

## 10. Permission matrix

C = Customer, S = Facility Staff, FM = Facility Manager, BOM = Business Operations Manager, A = System Administrator.
"own" = own data only; "fac" = assigned facilities only; "all" = all facilities.

| Function | C | S | FM | BOM | A |
|---|:-:|:-:|:-:|:-:|:-:|
| Browse catalog | ✔ | ✔ | ✔ | ✔ | ✔ |
| Reserve, pay, cancel reservation | own | | | | |
| Book check-in appointment | own | | | | |
| Look up reservation, verify identity, handover | | fac (assigned only) | fac | | |
| View my agreements, credentials, items, invoices | own | | | | |
| Change PIN / unlock / gate QR | own | | | | |
| Request transfer / move-out / renewal | own | | | | |
| Update unit physical status | | fac | fac | | |
| Inspect returned unit, propose charge | | fac (assigned only) | fac | | |
| Approve transfer, charge, refund | | | fac | | |
| Record refund payout | | fac | fac | | |
| Design and publish zones | | | | all | |
| View published zones | assigned | fac | fac | all | all |
| Edit unit notes, images and operational status | | | fac | | |
| Assign / reassign unit | | fac | fac | | |
| View facility rates | | | fac | all | all |
| Monitor agreements and payment status | | | fac | all (read) | |
| Check-in and move-out task board | | fac (view own, do assigned) | fac (view, assign, reassign, withdraw) | | |
| Daily work list | | fac | fac | | |
| Facility dashboard/report | | | fac | all | reports (read) |
| Waive late fee under FR-4-12 | | | | all | |
| Overdue cases: actions | | lock unit (fac) | fac | | |
| Support ticket: create | own | fac | fac | | |
| Support ticket: assign / handle | | fac | fac | | |
| Choose goods insurance plan, declare goods value | own | | | | |
| Compensation claim: submit, follow | own | | | | |
| Compensation claim: on-site inspection | | fac | fac | | |
| Compensation claim: assess, approve, record payout | | | fac | | |
| Compensation claims of all facilities | | | | all (read) | |
| Facility reservation list (all statuses) | | | fac | | |
| Facilities and unit type catalog | | | | all | all (read) |
| Rental policies and insurance plans | | | | all | all (read) |
| Fee catalog and price ranges | | | read | all | all (read) |
| Set facility rates (single or bulk) | | | | all | |
| Vouchers | | | read | create, toggle, read | |
| System-wide reports and export | | | | all | all (read) |
| User accounts, roles, facility assignment | | | | | ✔ |
| Login history, audit logs | | | | | ✔ |

---

## 11. Traceability and implementation status

Status of the current code (branch `dev`, commit `1cba986`, checked 19/12/2026). ✅ done · 🟡 partial · ❌ missing. Details in [BUSINESS_RULES_ROADMAP.md](BUSINESS_RULES_ROADMAP.md) and [TESTING.md](qa/TESTING.md).

| Flow / area | Teacher requirement | Status | Gap |
|---|---|---|---|
| Actors | 5 actors | ✅ | BOM is a separate role (`business_operations_manager`) with cross-facility scope. Admin reviews facility rates. Only BOM changes rates, price ranges or vouchers. |
| Common | Account functions | 🟡 | Register + OTP, login, Google Sign-In, profile and change password exist. **Forgot/reset password (FR-C-04) is missing**: no API endpoint (`PortalAuthPage` has no forgot-password button, #312). |
| Flow 1 | Reservation | 🟡 | Expected arrival time at booking is implemented (FR-2-01, `#booking-arrival-time`). Payment works with SePay QR and is covered end-to-end via the Development-only SePay simulate endpoint (`flow1-booking-payment.spec.js`). Cancellation refund follows BR-RSV-05 (#152). No-show handling (FR-2-11) is not implemented. |
| Flow 2 | Check-in & handover | 🟡 | Check-in uses an 8-character code and manual KYC fallback (#215, closed); staff verify the original document and inspect the unit, and staff eligibility is checked at assignment and handover (#211, closed). Expected arrival is advisory. **BR-OPS-02 gap (#308)**: handover check-in accepts inspection reports without items and photos. |
| Flow 3 | Rented unit management | 🟡 | Credentials, PIN, items, move-out, refund exist. **BR-TRF-03 violated**: a transfer can release the old unit before the real move-out (BR-07). Stored items are not confirmed by staff (BR-04). **Unit status transitions (FR-3-16) are not enforced** as in [section 6.1](#61-storage-unit): the code guard allows e.g. `occupied → available` without inspection. |
| Flow 4 | Rules, fees, revenue | 🟡 | Exists: facilities, warehouse builder (FR-4-17–20), unit types (`AdminController` create/update), fee catalog (late fee defaults to zero without a rule), vouchers (at most 3 conditions), system-wide policy versions per type with allowed values and history (FR-4-05 to FR-4-07, #27, #151, #152, #153), rate from a date (FR-4-14, #157). Waive late fee (`AdminController`) and compensation claims read (`GET`) exist; full claim workflow (FR-7-12 to FR-7-18) and FR-4-15 remain partial. Revenue filters and the 12-month trend are available (FR-4-11). |
| Flow 5 | Facility units & staff | 🟡 | Shared 3D map with 2.5D fallback in the local build (FR-5-04), agreements, reservation list of every status (FR-5-17, #62), unit assignment, staff accounts and dashboard (with `exportCsv`) exist. Manager shift routes/UI were removed (#184, FR-5-16), and the `/staff/shifts` URL now shows the task calendar (`AppRoutes.jsx:206`), while historical shift records remain in DB/code. Persistent auto-created tasks, the +24h fallback on legacy ticket assignment, the 30-day assignment window and a dedicated my-tasks filter remain open (FR-5-09, FR-5-10, FR-5-13, FR-5-15). Missing/partial: unit schedule (FR-5-18), affected future bookings/transfers on maintenance (FR-5-19), full facility report criteria (FR-5-20), staff deactivation guard (FR-5-21). |
| Flow 6 | Renewal & overdue | 🟡 | Renewal, delinquency cases, 5-day call support tickets (`EndDate`..`EndDate + 4`), suspension, and 4-day post-`EndDate` liquidation with mandatory deposit/goods forfeiture and customer notices (`#307`) are implemented (`BR-REN-02`, `BR-REN-04`). `FR-6-04` priority renewal remains open; needs seeded test data for overdue cases. |
| Flow 7 | Support & issues | ✅ | Tickets, messages, assignment, charge proposals, rating exist. The booking premium and its cancellation refund are implemented (BR-INS-06). Compensation claims remain planned (FR-7-12 to FR-7-18). |
| Non-functional | Section 9 | 🟡 | Met: NFR-03, NFR-04 (`OnTokenValidated`), NFR-06, NFR-11, NFR-13, NFR-14, NFR-16, NFR-18, NFR-20 (`MediaController`), NFR-21, NFR-22, NFR-24 (`/health`). Not met: NFR-15 (no login attempt limit). Partly or not verified: the others; performance (NFR-01, NFR-23) was never measured. |
| Admin | Accounts, roles, logs | ✅ | Users, roles, facility assignment, audit logs, login history exist. Locked accounts are rejected on login and on existing JWTs via `OnTokenValidated` in `Program.cs` (FR-8-06). |

---

## 12. Open issues

Decisions the team must confirm with the teacher:

1. **Resolved on 18/12/2026.** Only BOM can change prices, ranges, vouchers, fees and policy versions. Admin reviews prices, ranges, fees and policy versions (section 10).
2. **Cancellation policy (BR-RSV-05):** decided on 13/12/2026 (#152). ≥ 3 days before the start date: 100 % of rent; 1–2 days: 50 %; the start date: 0 %. The deposit is always refunded. The booking fee is never refunded. No-show (FR-2-11) is still open.
3. **Resolved on 19/12/2026 (#307 / #340):** Liquidation threshold (`BR-REN-04`) is **4 days after `EndDate`** (`default_after_days = 4`), with 5-day customer call follow-up (`EndDate` through `EndDate + 4`) via Support Tickets; after 4 days, 100% deposit and remaining goods belong to the enterprise.
4. **Transfers:** whether changing facility, upgrade and downgrade are all allowed, and who approves each case (ROADMAP §0).
5. **Goods insurance and compensation:** in scope after the demo (BR-INS-01 to BR-INS-06), following the lecturer's feedback of 04/11/2026 to teams with this topic. To confirm: the plan values and caps (BR-INS-01, BR-INS-02), whether the customer can change the plan during an agreement, and the check-in handover photos. Photos are the evidence for claims (FR-7-14) but are not taken at check-in now (D15).
6. **Appointments:** slot length and capacity per slot.
7. **Unit status transitions:** confirm the strict model in [section 6.1](#61-storage-unit) (then the code guard must be tightened), or document which extra manual transitions staff are allowed to make.
8. **Revenue definition (FR-4-10):** confirm that the insurance premium counts as rental revenue and that net revenue subtracts compensation paid out. The dashboard now excludes held deposits. Confirm the allocation of partial payments and tax on cancellation refunds.
9. **NFR targets:** confirm the demo-scale performance targets (NFR-01, NFR-23), the browser list (NFR-28) and the uptime target (NFR-07) with the deploy plan.
10. **Resolved on 17/12/2026.** Only BOM changes facility rates and price ranges. Admin reviews all facilities and FM reviews the assigned facility (FR-4-03, FR-4-14, FR-5-05).
