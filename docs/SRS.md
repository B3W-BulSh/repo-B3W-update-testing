# Software Requirements Specification (SRS)

## Self-Storage Facility Rental and Management System
### Hệ thống quản lý và cho thuê kho lưu trữ tự phục vụ

| Item | Value |
|---|---|
| Course | SWP391 |
| Document version | 1.1 |
| Date | 02/12/2026 |
| Status | Draft for review |
| Baseline code | branch `main` of the monorepo (commit `c3bab26`) |

### Revision history

| Version | Date | Description |
|---|---|---|
| 1.0 | 01/12/2026 | First version. Based on the teacher's topic description (5 actors, Flows 1–7) and the current source code. |
| 1.1 | 02/12/2026 | Checked against the code. Fixed broken references and baseline; aligned state models, entity count and liquidation default with the code; added missing gaps (password reset, facility price permissions, locked-account sessions, promotion condition limit, unit transitions). |
| 1.2 | 12/12/2026 | Rewrote Flows 4–7 (sections 4.4–4.7) with ideas from the public QueenKho project of another team, rewritten for GoBox and checked against the code on `dev` (`68f501d`). Each requirement has a Code column (exists / partial / proposed). Requirement IDs of Flows 4–5 changed; references updated. |
| 1.3 | 12/12/2026 | Staff work follows the task-board model of the QueenKho project (rewritten for GoBox): no staff shifts; tasks are due at desk closing time; staff take open tasks, the FM assigns and takes back. Changed FR-2-02, FR-5-09, FR-5-10, FR-5-13, BR-OPS-01; added FR-5-14 to FR-5-16. The code still has shifts (FR-5-16). |
| 1.4 | 12/12/2026 | Added the expected arrival time for check-in (FR-2-01, FR-2-02): chosen at booking within desk hours, default 09:00, shown on the check-in task; not a slot. Follows the default appointment time rule of the QueenKho project. |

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
- Delivery/moving services, insurance products and accounting/ERP export.
- Sharing a unit with other people (authorized members). This feature was deliberately removed.

### 1.3 Definitions and abbreviations

| Term | Meaning |
|---|---|
| Facility | A physical storage site (e.g. "Thu Duc Self Storage"). |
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
- [docs/upstream/ROLES_AND_PERMISSIONS.md](upstream/ROLES_AND_PERMISSIONS.md), [API_CONTRACT.md](upstream/API_CONTRACT.md), [DB_SCHEMA.md](upstream/DB_SCHEMA.md): original design documents.
- [docs/ROADMAP.md](ROADMAP.md), [docs/TESTING.md](TESTING.md), [docs/BASELINE_VERIFICATION.md](BASELINE_VERIFICATION.md): known gaps, business-rule bugs and baseline test results.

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
| System Administrator | Whole system (technical) | Manage accounts, roles, permissions, audit | Technical user |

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
| UC-22 | Manage units of a facility (type, size, location, price, status, 2D map) | Facility Manager | 5 | Must |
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

---

## 4. Functional requirements by flow

Each flow lists the requirements (FR), the main scenario, alternatives and the business rules (BR, see [section 5](#5-business-rules)) it uses.

### 4.0 Common functions

| ID | Requirement |
|---|---|
| FR-C-01 | The system shall let a visitor register as a Storage Customer with email and password, confirmed by an email OTP. |
| FR-C-02 | The system shall let users log in with email/password or Google Sign-In and issue a JWT. |
| FR-C-03 | The system shall show each user only the menus and data allowed by their role and assigned facility ([section 10](#10-permission-matrix)). |
| FR-C-04 | The system shall let users reset a forgotten password through email. |
| FR-C-05 | The system shall send in-app real-time notifications (SignalR) and emails for important events: payment received, reservation expiring, check-in confirmed, renewal due, overdue, ticket updated. |
| FR-C-06 | The system shall let users view and update their own profile. Customers also store phone number, address and identity document information. |
| FR-C-07 | The system shall record every login attempt (success or failure, time, IP, device) and every data-changing action in the audit log. |

---

### 4.1 Flow 1 — Storage Unit Reservation (Must have)

**Goal:** a customer finds a suitable unit, holds it, and pays to confirm the reservation.
**Actors:** Storage Customer (primary), SePay (external), System (hold expiry job).

| ID | Requirement |
|---|---|
| FR-1-01 | The system shall list active facilities with address, opening hours, photos and a summary of available units. |
| FR-1-02 | The system shall let the customer filter units by facility, unit type, size (width × length × height, m²) and price range. |
| FR-1-03 | The system shall show, for each unit type at a facility, the monthly rent, deposit, booking fee and the number of available units for the chosen start date and period. |
| FR-1-04 | The system shall show the facility map (2D layout) with each unit's status. |
| FR-1-05 | The customer shall create a reservation by choosing facility, unit type (or a specific available unit), start date and rental period in months (BR-RSV-02). |
| FR-1-06 | The system shall calculate and show the quote before confirmation: rent for the first period, deposit, booking fee, discount (promotion code), tax and total (BR-FIN-01, BR-FIN-04). |
| FR-1-07 | On confirmation the system shall create the reservation in status `awaiting_deposit`, create an `open` invoice, and hold the unit for 15 minutes (BR-RSV-01). |
| FR-1-08 | The system shall never let two active reservations/agreements hold the same unit for overlapping dates (BR-RSV-03). |
| FR-1-09 | The system shall generate a VietQR code with the exact amount and a unique transfer reference for the invoice. |
| FR-1-10 | When the payment webhook confirms the full amount, the system shall mark the invoice `paid`, the reservation `confirmed`, and create the rental agreement in status `scheduled`. The webhook shall be idempotent: a repeated notification must not create a second payment (BR-FIN-05). |
| FR-1-11 | If the hold expires before payment, the system shall automatically set the reservation to `expired`, release the unit and void the invoice. |
| FR-1-12 | The customer shall be able to cancel a reservation. The refund follows the cancellation policy (BR-RSV-05). The customer sees the refund amount before confirming. A paid reservation can be cancelled up to and including the start date; after that it is a no-show (FR-2-11). |
| FR-1-13 | The customer shall see a list of their reservations with status, unit, dates and invoice. |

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

**Postcondition:** reservation `confirmed`, agreement `scheduled`, unit `reserved`, invoice `paid`.

---

### 4.2 Flow 2 — Storage Check-in and Handover (Must have)

**Goal:** the customer receives the unit at the facility on the scheduled appointment.
**Actors:** Storage Customer, Facility Staff (primary), Facility Manager.

| ID | Requirement |
|---|---|
| FR-2-01 | When booking, the customer shall choose an **expected arrival time** on the start date, between desk opening time and one hour before desk closing (07:00–20:00 by default). If the customer does not choose, the system shall use **09:00**. The time is a notice for staff, not a booked slot: there is no limit on the number of customers per hour (D9). The customer can come at another time on that day during desk hours (BR-OPS-01). |
| FR-2-02 | The check-in task shall show the expected arrival time, and staff shall see the check-in tasks of a day sorted by it. The task is due at desk closing time of the start date (FR-5-10). When the expected arrival time has passed and the customer has not checked in, staff shall contact the customer; the no-show rule is defined later. No staff shifts are used (FR-5-16). |
| FR-2-03 | The customer shall see a check-in QR code for the reservation. |
| FR-2-04 | Staff shall look up the reservation by scanning the QR code, or by reservation code, phone number or customer name. Only reservations of the staff's facility are visible. |
| FR-2-05 | Staff shall verify the customer's identity against the identity document (CCCD) and record the verification method and result. |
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
| FR-3-14 | The Facility Manager shall approve the refund; staff or the manager records the payout (bank transfer or cash at the counter) with a reference. |
| FR-3-15 | After move-out the system shall set the agreement to `completed`, revoke all credentials, and set the unit to `cleaning`; when cleaning is done staff set it to `available`. |
| FR-3-16 | Staff shall update the unit status at any time to `available`, `occupied`, `cleaning`, `maintenance`, `damaged`, `pending_inspection` or `out_of_service`, following the allowed transitions ([section 6.1](#61-storage-unit)). Each change is stored in the unit status history. |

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
**Preconditions:** the user has the BOM role. The BOM sees business data of all facilities.

**How to read sections 4.4–4.7.** These sections were rewritten on 12/12/2026. Ideas for the rules came from the public QueenKho project of another team for the same assignment (`Duyhoang1004/QueenKho_Self-Storage-Facility-Rental-and-Management-System`, `docs/business-rules.md` and `docs/kich-ban-demo-7-flow.md`). Each rule was rewritten for GoBox and checked against GoBox code. No text was copied. The **Code** column shows what exists on `dev` (commit `68f501d`):

- ✅ **Exists:** an API endpoint or service method for the requirement exists. This does not mean that the behaviour was tested end to end.
- ◐ **Partial:** part of the requirement exists; the gap is written in the row.
- ○ **Proposed:** no code was found. The team must accept or reject the rule before work starts.

| ID | Requirement | Code |
|---|---|---|
| FR-4-01 | The BOM shall create and edit facilities (name, address, opening hours, contact, photos) and activate or deactivate them. A deactivated facility does not accept new reservations. Existing agreements continue. | ✅ `api/admin/facilities`, `facilities/{id}/status` |
| FR-4-02 | The BOM shall manage the unit type catalog for all facilities. A unit type name is unique. Area, volume and price values are greater than 0. | ◐ `storage-categories` endpoints exist. Uniqueness and value checks not verified |
| FR-4-03 | The BOM shall set a price range (minimum and maximum monthly rent) per unit type. The system shall reject a facility rate outside the range (BR-FIN-03). | ◐ The check exists (`BusinessOperationsService.cs:72`). No BOM screen or endpoint to edit ranges was found |
| FR-4-04 | A price change shall apply only to new reservations and to the next renewal. Reservations and agreements that exist keep the amounts already invoiced. | ✅ Reservations store price snapshots (`MonthlyRateSnapshot`, `DepositSnapshot`, `BookingFeeSnapshot`) |
| FR-4-05 | Rental policies shall be **versioned** per facility. Exactly one version is active per facility. A change publishes a new version and never overwrites an old one. The BOM can make an older version active again. An agreement keeps the version that was active when it was signed. The BOM can see the version history. | ◐ Policy versions are read by the lifecycle job (`StorageLifecycleService.cs`, `LoadOverduePolicyAsync`). No BOM endpoint to create or activate versions was found |
| FR-4-06 | Each policy value shall have an allowed range that the system checks on save (for example: deposit 1–3 months of rent, late fee per day 0–50 % of daily rent, grace days, days before access suspension, days before liquidation). | ○ Ranges to be confirmed by the team |
| FR-4-07 | Cancellation rules before check-in (notice times and refund percentages) shall be one fixed rule for the whole system. The BOM and FM do not change them per facility. | ◐ Values decided on 13/12/2026 (#152, see BR-RSV-05). The BOM edits them through the system-wide `cancellation` policy version |
| FR-4-08 | The BOM shall manage the fee catalog: booking fee, late fee, damage fee, lost key fee, cleaning fee and others. Each fee is flat, percentage or per day. | ✅ `pricing/fees` |
| FR-4-09 | The BOM shall create vouchers: code 3–30 characters; fixed amount or percentage of rent with a maximum amount; minimum rental months; facility and unit type it applies to (empty = all); validity dates; total uses and uses per customer. A voucher that does not apply to the selected unit type is rejected with a clear message. | ◐ `promotions` endpoints exist. Unit type restriction and limits not verified |
| FR-4-10 | Revenue shall be counted on the date the money was received, from successful payments only. Reports show four separate figures: rental revenue (rent, plus deposit kept as a fee), fee income (late fee, damage fee), refunded amount, and deposit currently held. A deposit is not revenue until it is kept. A fee deducted from a deposit counts as fee income, but not as new cash received. | ○ Calculation of `/admin/revenue` not verified against this rule |
| FR-4-11 | The BOM shall see a dashboard and reports per facility, unit type and period: revenue, occupancy, active and overdue agreements, new reservations. Each report can be exported to CSV. | ◐ `dashboard/overview` and pages `/admin/revenue`, `/admin/capacity`, `/admin/facility-report` exist. Export not verified |
| FR-4-12 | The BOM shall waive the late fee of an overdue agreement in any facility. A reason of 5–400 characters is required. A late fee can be waived once per overdue period. Liquidation still charges the full amount. | ○ Only the FM action `waived` exists (Flow 6) |
| FR-4-13 | Every change to facilities, policies, prices, fees and vouchers shall be written to the audit log with old value, new value, user and time. | ◐ Audit log exists (`api/admin/audit-logs`). Coverage of each change not verified |

**Report contents (minimum)**

| Report | Dimensions | Measures |
|---|---|---|
| Revenue | facility, unit type, month | rental revenue, fee income, refunded, deposit held |
| Occupancy | facility, unit type, date | total units, occupied, available, maintenance, occupancy % |
| Rental status | facility, status | number of agreements per status |
| Overdue | facility | number of cases, amount overdue, late fees, waived |

---

### 4.5 Flow 5 — Facility Storage and Staff Management (Must have)

**Goal:** the Facility Manager (FM) runs one facility: units, unit assignment, agreements, staff and the task board.
**Actors:** Facility Manager (primary), Facility Staff.
**Preconditions:** the FM is assigned to the facility (FR-8-03). All data is limited to the FM's facilities.

| ID | Requirement | Code |
|---|---|---|
| FR-5-01 | The FM shall see a facility dashboard with real figures only: units by status and occupancy rate, reservations waiting for a unit, today's tasks (open, in progress, overdue), agreements that end in 7 days or less, overdue agreements, refunds waiting, revenue of the month. Each figure opens the matching screen. | ◐ `facilities/{id}/dashboard`. Links and each figure not verified |
| FR-5-02 | The FM shall create and edit units of the facility: code, unit type, floor or zone, position on the 2D map and status. A unit with an active agreement cannot be removed. | ✅ `units` endpoints |
| FR-5-03 | The FM shall change a unit status by hand only between `available` and `maintenance`. `occupied` and `reserved` are set by the system. A change to `maintenance` requires a reason of 10–500 characters. | ◐ Status change exists (staff `UpdateUnitStatusAsync`). Allowed transitions and reason length not verified |
| FR-5-04 | The FM shall edit the 2D map of the facility per floor. The map shows for each unit when it becomes free and when the next reservation starts. | ◐ `map-layout` exists. "Free from" and "next reservation" labels not verified |
| FR-5-05 | The FM shall set facility rates per unit type (monthly rate, deposit, booking fee, valid from) inside the BOM price range (FR-4-03). | ◐ The FM can only view rates. `PUT facilities/{id}/pricing/rates` allows BOM and Admin only (`ManagerController.cs:622`) |
| FR-5-06 | The FM shall list the facility's agreements with filters (status, end date, payment status) and sort them by end date. The FM opens the agreement detail (invoices, payments, handovers, tickets). | ✅ `facilities/{id}/agreements`, `agreements/{id}` |
| FR-5-07 | The FM shall assign or reassign a unit to a reservation or agreement. The system offers only units that are free for the whole period. | ✅ `assign-unit`, `reassign-unit` |
| FR-5-08 | The FM shall see one list of upcoming check-ins, move-outs, renewals and overdue cases with due dates, and assign the inspection for a move-out. | ✅ `expiring-cases`, `check-ins`, `assign-inspection` |
| FR-5-09 | The system shall create staff tasks automatically on the facility task board: a check-in task when a reservation is confirmed, a move-out task when a move-out is requested, a support task when a ticket is created. An agreement has at most one open check-in task and one open move-out task. The FM can also create maintenance and other tasks. | ◐ Tasks are created only by the FM (`staff-tasks`, `tickets/{id}/assign-staff`). No automatic tasks |
| FR-5-10 | A task is due at **desk closing time (21:00 by default) of its appointment day**. If that time has passed when the task is created, the task is due at closing time today (before closing) or the next day. A scheduled job marks open and in-progress tasks past their due time as `overdue`. | ○ Today a support task without a due time gets now + 24 hours (`FacilityManagerService.Tickets.cs:640`) |
| FR-5-11 | The FM shall create staff accounts for their own facility only. The system assigns the facility; the FM cannot choose another facility, change roles or create an FM. The FM sets the first password (6 characters or more). | ◐ `staffs` endpoints exist. Restrictions not verified |
| FR-5-12 | The staff list shall show name, phone, email, status, number of tasks in progress and number of tasks done this month. The FM can activate or deactivate a staff account. | ◐ List and `staffs/{id}/status` exist. Task counts not verified |
| FR-5-13 | Staff and the FM of the same facility shall see the task board, filter it by status, type and "my tasks", and search it. Urgent support tasks (lock or access, security, goods damage or loss) are shown first. Staff shall see a daily work list for a chosen day (default today). | ◐ Staff task list exists. Urgent order, "my tasks" filter and day filter not found |
| FR-5-14 | A staff member of the facility shall take an open task that is not overdue; the first one to take it gets it. Staff cannot hand a task back. The FM shall assign or reassign a task to an active staff member of the same facility, and only the FM can take a task back from a staff member while it is in progress; the task becomes open again. | ○ No "take task" for staff; FM assigns only |
| FR-5-15 | A check-in or move-out task can be assigned or taken only from 30 days before its due date. Earlier, the system rejects it and shows the date from which it opens. A refund payout task goes to the FM, not to staff (staff do not hold the facility bank account). | ○ |
| FR-5-16 | The system shall not use staff shifts: no shift scheduling, weekly roster or shift check-in/out. Work is managed only through the task board. | ⚠ Code still has shifts (`ManagerShifts.jsx`, `shifts`, `shift-assignments/batch-save`, staff `CheckInShiftAsync`/`CheckOutShiftAsync`). To be removed |

---

### 4.6 Flow 6 — Storage Renewal and Overdue Handling (Nice to have)

**Goal:** keep agreements paid and handle the ones that are not.
**Actors:** Storage Customer, Facility Manager, Facility Staff, System (scheduled jobs).

| ID | Requirement | Code |
|---|---|---|
| FR-6-01 | Seven days before the end date, the system shall set the agreement to `expiring_soon` and remind the customer in the app and by email. The FM is also reminded if the customer has not renewed. Each reminder is sent once. | ✅ T-7 step in `StorageLifecycleService.cs`. FM reminder not verified |
| FR-6-02 | The customer shall renew an agreement for 1–12 months. The amount uses the current listed price of the facility and any valid voucher. The system creates a renewal invoice and holds it for 15 minutes (BR-REN-01). | ✅ `RenewAgreementAsync`, `RenewalHoldMinutes` |
| FR-6-03 | When the renewal invoice is paid, the new period continues from the old end date. If the old end date has passed, the new period starts today. | ◐ End date extension exists. "Starts today" rule not verified |
| FR-6-04 | Priority renewal ends at the end of (end date − 3 days). After that, the customer can renew only if no other customer has reserved the same unit. Otherwise the system rejects the renewal with a clear message. | ○ |
| FR-6-05 | When an invoice is unpaid after its due date, the system shall mark it overdue, open a delinquency case in `grace` status and set the agreement to `overdue`. | ✅ Lifecycle job step 1 |
| FR-6-06 | The system shall add a late fee per day overdue, using the active late fee rule (BR-REN-02). | ✅ `late_fee` rules in the lifecycle job |
| FR-6-07 | When the grace period ends, the system shall suspend the customer's access credentials until the debt is paid (BR-REN-03). The system does not issue a new PIN for an overdue agreement. | ✅ Step 2b of the lifecycle job. PIN block not verified |
| FR-6-08 | The FM shall see the delinquency cases of the facility and record actions: reminder sent, customer contacted, payment plan, late fee waived, credential suspended, note. A late fee waiver needs a reason and is allowed once per overdue period. | ◐ `delinquency-cases/{id}/actions`. Once-per-period rule not found |
| FR-6-09 | Staff shall lock the unit of an overdue agreement and record it. | ✅ `LockAgreementAccessAsync` |
| FR-6-10 | When the customer pays the full debt, the case becomes `cured` and access is restored. | ◐ Status `cured` exists. Automatic restore not verified |
| FR-6-11 | When the debt passes the liquidation limit, the FM may liquidate the agreement: seal the unit, notify the customer and handle the goods by the policy (BR-REN-04). | ✅ `agreements/{id}/liquidate` |

---

### 4.7 Flow 7 — Support Request and Issue Handling (Nice to have)

**Goal:** resolve problems with units, locks, access codes, payments and stored items.
**Actors:** Storage Customer, Facility Staff, Facility Manager.

| ID | Requirement | Code |
|---|---|---|
| FR-7-01 | The customer shall create a support ticket for one of their own agreements that is active, overdue or waiting for move-out. General questions go to the hotline. The description has 10–1000 characters; photos can be attached. | ◐ `CreateTicketAsync` exists. Agreement status check and length limits not verified |
| FR-7-02 | Ticket categories: lock or access problem, security, facility damage, cleaning, goods damage, goods loss, payment, other. Lock, security, goods damage and goods loss are **urgent**. An urgent ticket creates an urgent support task that is shown first to staff. | ○ Categories and urgent task to be confirmed |
| FR-7-03 | Staff and the FM shall create tickets for problems found on site (lost key, broken lock, damaged unit, security incident, problem at check-in). | ✅ `facilities/{id}/tickets`, `CreateCheckInIncidentTicketAsync` |
| FR-7-04 | The FM shall assign a ticket to a staff member. Staff may also take an open ticket of their facility. | ✅ `tickets/{id}/assign-staff`, `AssignTicketToMeAsync` |
| FR-7-05 | Ticket participants shall exchange messages in the ticket. The customer is notified of each reply. | ✅ Message endpoints. Notification not verified |
| FR-7-06 | Only the staff member who holds the ticket can resolve it. A resolution note (up to 1000 characters) is required. The task and the ticket are closed in one transaction and logged. | ◐ `ResolveTicketAsync` exists. Holder check and required note not verified |
| FR-7-07 | For a lock or access ticket, staff shall issue a new 6-digit PIN that is not in use. This is not allowed for an overdue agreement (FR-6-07). | ○ |
| FR-7-08 | If the unit needs repair, staff shall create a maintenance order and set the unit to `maintenance`. | ✅ `CreateMaintenanceOrderAsync` |
| FR-7-09 | If the unit cannot be used and the customer did not cause it, the FM shall move the customer to an equivalent unit at no cost. | ◐ `reassign-unit` exists. "No cost" rule not verified |
| FR-7-10 | If the customer caused the problem (damage, lost key, extra cleaning), staff shall propose a charge with evidence. The FM approves, changes or rejects it. An approved charge is added to an invoice or deducted from the deposit at move-out. | ✅ `ProposeTicketChargeAsync`, `charge-proposals/{id}/decide` |
| FR-7-11 | When a ticket is resolved, the customer confirms it ("Fixed") and rates the service (1–5 stars); the ticket is closed. If the customer answers "Not fixed", a reason is required and the ticket opens again with a new task. If the customer does not answer in 3 days, the system closes the ticket. | ◐ `ConfirmAndRateTicketAsync` exists. Reopen and auto-close not found |

---

### 4.8 System administration

| ID | Requirement |
|---|---|
| FR-8-01 | The Admin shall list, search, create, lock and unlock user accounts. |
| FR-8-02 | The Admin shall assign one or more roles to a user: Storage Customer, Facility Staff, Facility Manager, Business Operations Manager, System Administrator. |
| FR-8-03 | The Admin shall assign Facility Staff and Facility Managers to one or more facilities. This assignment defines which facility data they can see and change. |
| FR-8-04 | The system shall enforce data access on the server for every request: customers see only their own data; staff and FMs see only their assigned facilities; BOM sees all facilities' business data; Admin sees account and audit data. |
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
| BR-RSV-05 | Cancellation and no-show: refund of paid amounts depends on notice time before the start date. The deposit is refunded in full. The rent (with its VAT) is refunded by notice tier. The booking fee (with its VAT) is not refunded. | **≥ 3 days before the start date: 100 % of rent; 1–2 days: 50 %; the start date: 0 %** | policy |
| BR-FIN-01 | Deposit = monthly rent × deposit months, unless the facility price sets a specific deposit. First invoice = first period rent + deposit + booking fee − discount + tax. | **1 month** | policy |
| BR-FIN-02 | Deposit refund at move-out = deposit − unpaid rent − approved charges. Negative result → invoice for the difference. Refund is paid only after manager approval. | — | fixed |
| BR-FIN-03 | Facility monthly rent must lie inside the price range set by the BOM for that unit type. | — | fixed |
| BR-FIN-04 | Promotion: percentage (≤ 100%) or fixed amount; validity dates; total usage limit and per-customer limit; at most 3 conditions; one promotion per invoice. | — | fixed |
| BR-FIN-05 | A bank notification is matched to an invoice by transfer reference and amount. The same notification processed twice must not create two payments. | — | fixed |
| BR-REN-01 | Renewal length and payment hold. | **1–12 months, 15-minute hold** | policy |
| BR-REN-02 | Late fee per day overdue, as a percentage of the daily rent. | **150 % of daily rent per day** | policy |
| BR-REN-03 | Access is suspended from 00:00 on the day after an unpaid invoice is due, and restored automatically when paid. | **next day** | policy |
| BR-REN-04 | An agreement can be liquidated only when overdue/defaulted past the liquidation threshold, after notices to the customer. More than the threshold days overdue moves the agreement to `defaulted` and the delinquency case to `termination_started`. | **30 days overdue** (grace 0 days); final value to be confirmed by BOM | policy |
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
    overdue --> active: debt paid
    overdue --> defaulted: past liquidation threshold (BR-REN-04)
    defaulted --> terminated: liquidation
    overdue --> terminated
    active --> move_out_scheduled: move-out requested
    expiring_soon --> move_out_scheduled
    overdue --> move_out_scheduled
    move_out_scheduled --> checkout_pending: unit inspected
    checkout_pending --> completed: settlement done
    active --> expired: end date passed
    expired --> extended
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

Main entities (the code has 59 entity classes, see [DB_SCHEMA.md](upstream/DB_SCHEMA.md); the 59th, `AuthorizedAccessMember`, is left over from the removed unit-sharing feature and is not used by any requirement):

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

Data rules:
- Money: `decimal(18,2)`, VND. Dimensions: `decimal` with at least 2 decimal places, explicit precision.
- Dates stored in UTC; displayed in `Asia/Ho_Chi_Minh`.
- Financial records (invoices, payments, refunds, handovers, inspections) are never deleted; corrections are made by new records (void, refund, adjustment).
- Personal data (CCCD, phone, address) is visible only to the customer, staff/FM of the facility where the customer rents, and the Admin.

---

## 8. External interface requirements

### 8.1 User interfaces
- Public pages: home, facility catalog, unit detail with 2D map, login/register.
- Customer portal: reservations, my units (credentials, items, invoices, transfer, move-out), renewals, support tickets, profile.
- Staff portal: task board and daily work list, reservation lookup/QR scan, handover, units, move-out inspections, tickets, refunds queue.
- Facility Manager portal: dashboard, units and map, prices and promotions (facility scope), agreements, transfers, charge and refund approvals, delinquency, staff and the task board.
- Business Operations Manager portal: facilities, policies, price ranges, fees, promotions, system dashboard, reports and export.
- Admin portal: users, roles, facility assignments, login history, audit logs.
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

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Performance | 95 % of API requests respond in under 1 second with 100 concurrent users on the reference server. Catalog pages load in under 3 seconds on 4G. |
| NFR-02 | Concurrency | Two customers reserving the last unit at the same time: exactly one succeeds (BR-RSV-03). Duplicate webhooks never create duplicate payments (BR-FIN-05). |
| NFR-03 | Security | Passwords hashed with BCrypt. All traffic over HTTPS. JWT expires (default 8 hours). Secrets are not stored in source control. |
| NFR-04 | Authorization | Every API endpoint checks role **and** facility scope on the server; hiding buttons in the UI is not enough. A customer calling the API with another customer's ID gets 403/404. |
| NFR-05 | Auditability | All changes to money, prices, policies, roles and unit status are logged with user, time, old and new values. Logs are kept at least 1 year. |
| NFR-06 | Reliability | Background jobs (hold expiry, overdue, renewal, transfer expiry) are idempotent and safe to re-run; if the server restarts, missed work is done on the next run. |
| NFR-07 | Availability | 99 % monthly uptime during opening hours. Daily database backup, restore tested. |
| NFR-08 | Data integrity | Database constraints (FK, CHECK, UNIQUE) protect core invariants; schema changes go through versioned migrations. |
| NFR-09 | Usability | Main customer tasks (reserve and pay, view PIN) take at most 5 screens. Error messages are clear and in one language per UI locale. |
| NFR-10 | Privacy | Personal data and ID images are only shown to authorized roles; ID documents are not exposed in public URLs. Complies with Vietnam Decree 13/2023 on personal data protection. |
| NFR-11 | Maintainability | Automated tests run in CI on every pull request; the build must pass before merge. |
| NFR-12 | Localization | Currency VND with thousands separators; dates in dd/MM/yyyy; time zone UTC+7. |

---

## 10. Permission matrix

C = Customer, S = Facility Staff, FM = Facility Manager, BOM = Business Operations Manager, A = System Administrator.
"own" = own data only; "fac" = assigned facilities only; "all" = all facilities.

| Function | C | S | FM | BOM | A |
|---|:-:|:-:|:-:|:-:|:-:|
| Browse catalog | ✔ | ✔ | ✔ | ✔ | ✔ |
| Reserve, pay, cancel reservation | own | | | | |
| Book check-in appointment | own | | | | |
| Look up reservation, verify identity, handover | | fac | fac | | |
| View my agreements, credentials, items, invoices | own | | | | |
| Change PIN / unlock / gate QR | own | | | | |
| Request transfer / move-out / renewal | own | | | | |
| Update unit physical status | | fac | fac | | |
| Inspect returned unit, propose charge | | fac | fac | | |
| Approve transfer, charge, refund | | | fac | | |
| Record refund payout | | fac | fac | | |
| Manage units and 2D map | | | fac | | |
| Assign / reassign unit | | fac | fac | | |
| Set facility prices (within ranges) | | | fac | | |
| Monitor agreements and payment status | | | fac | all (read) | |
| Task board (view, take, assign, take back) | | fac (view, take own) | fac | | |
| Daily work list | | fac | fac | | |
| Facility dashboard/report | | | fac | all | |
| Overdue cases: actions | | lock unit (fac) | fac | | |
| Support ticket: create | own | fac | fac | | |
| Support ticket: assign / handle | | fac | fac | | |
| Manage facilities list | | | | all | |
| Rental policies, price ranges, fee catalog, promotions | | | | all | |
| System-wide reports and export | | | | all | |
| User accounts, roles, facility assignment | | | | | ✔ |
| Login history, audit logs | | | | | ✔ |

---

## 11. Traceability and implementation status

Status of the current code (branch `main`, commit `c3bab26`, checked 02/12/2026). ✅ done · 🟡 partial · ❌ missing. Details in [ROADMAP.md](ROADMAP.md) and [TESTING.md](TESTING.md).

| Flow / area | Teacher requirement | Status | Gap |
|---|---|---|---|
| Actors | 5 actors | 🟡 | **Business Operations Manager role is missing**: it was merged into Facility Manager (`RoleConstants.BusinessOperationsManager` is marked obsolete), and its functions are split between FM and Admin. Must be restored as a separate role with all-facility scope. |
| Common | Account functions | 🟡 | Register + OTP, login, Google Sign-In, profile and change password exist. **Forgot/reset password (FR-C-04) is missing**: no API endpoint, and the "Forgot password?" button on the login page does nothing. |
| Flow 1 | Reservation | ✅ | Works up to payment; end-to-end test blocked until a SePay sandbox / test webhook exists. Cancellation refund follows BR-RSV-05 (#152). No-show handling (FR-2-11) is not implemented. |
| Flow 2 | Check-in & handover | 🟡 | QR lookup, CCCD verification, inspection and handover exist. Slots are not used (D9). **The expected arrival time (FR-2-01) is missing**: `Reservation.StartDate` is a date only; the unused `Appointment` entity (`StartsAt`) could hold it. The check-in task with a due time at desk closing (FR-2-02, FR-5-10) is missing. |
| Flow 3 | Rented unit management | 🟡 | Credentials, PIN, items, move-out, refund exist. **BR-TRF-03 violated**: a transfer can release the old unit before the real move-out (BR-07). Stored items are not confirmed by staff (BR-04). **Unit status transitions (FR-3-16) are not enforced** as in [section 6.1](#61-storage-unit): the code guard allows e.g. `occupied → available` without inspection. |
| Flow 4 | Rules, fees, revenue | 🟡 | Fee catalog, price ranges, promotions and an admin dashboard with one CSV export (built in the frontend) exist. **Rental policies are not editable** (`PolicyVersion` is only seeded); late fee is locked at 150 % (other values are rejected); no export by unit type/status, no Excel. No check found for the "at most 3 conditions" limit on promotions (BR-FIN-04). |
| Flow 5 | Facility units & staff | 🟡 | Units, 2D map, agreements, tasks, dashboard exist. Shift screens still exist and must be removed (FR-5-16); automatic tasks, taking tasks and the 21:00 due time are missing (FR-5-09, FR-5-10, FR-5-14). **The FM cannot set facility prices (FR-5-05)**: changing rates and fees (`PUT pricing/rates`, `PUT pricing/fees`) is allowed for System Administrator only; the FM can only view them. Staff daily list is not filtered by day (FR-5-13). |
| Flow 6 | Renewal & overdue | ✅ | Renewal, delinquency cases, suspension, liquidation exist (default threshold 30 days overdue → `defaulted`). Needs seeded test data for overdue cases. |
| Flow 7 | Support & issues | ✅ | Tickets, messages, assignment, charge proposals, rating exist. No compensation flow for customers' damaged goods (BR-06). |
| Admin | Accounts, roles, logs | 🟡 | Users, roles, facility assignment, audit logs, login history exist. **Locked accounts keep working sessions (FR-8-06)**: JWT validation does not check user status, so a locked user's existing token stays valid until it expires (up to 8 hours). |

---

## 12. Open issues

Decisions the team must confirm with the teacher:

1. **Business Operations Manager vs. System Administrator:** confirm that pricing/fee/policy management belongs to BOM and not to Admin. Current code: facility rates and the fee catalog can be changed only by Admin; promotions and pricing config by FM and Admin; the FM can only view rates and fees.
2. **Cancellation policy (BR-RSV-05):** decided on 13/12/2026 (#152). ≥ 3 days before the start date: 100 % of rent; 1–2 days: 50 %; the start date: 0 %. The deposit is always refunded. The booking fee is never refunded. No-show (FR-2-11) is still open.
3. **Liquidation threshold (BR-REN-04):** confirm the 30-day default used by the code, and the required notices before goods can be disposed of.
4. **Transfers:** whether changing facility, upgrade and downgrade are all allowed, and who approves each case (ROADMAP §0).
5. **Compensation for customers' goods:** whether it is in scope (currently not), and the liability cap.
6. **Appointments:** slot length and capacity per slot.
7. **Unit status transitions:** confirm the strict model in [section 6.1](#61-storage-unit) (then the code guard must be tightened), or document which extra manual transitions staff are allowed to make.
