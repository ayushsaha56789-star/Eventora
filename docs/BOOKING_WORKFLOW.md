# Eventora — Booking Workflow (Core MVP)

This workflow is built in **Phase 3**. All of its rules run in Java (`booking/BookingStateMachine`, `booking/BookingService`). The database adds its own guarantees on top.

## The 15 MVP steps → where each one happens

| # | Step | Endpoint | Effect in the database |
|---|---|---|---|
| 1 | Customer registers or logs in | `POST /api/auth/register` · `/login` | `users`, `customer_profiles` |
| 2–3 | Customer creates an event (type, date, city, guest count, budget) | `POST /api/events` | `events` + an OWNER row in `event_members` |
| 4 | Customer searches for vendors | `GET /api/vendors?...` | read only |
| 5 | Customer views a vendor profile and packages | `GET /api/vendors/{slug}` | read only |
| 6 | Customer compares up to 3 packages | `GET /api/packages/compare?ids=` | read only; more than 3 ids → 400 |
| 7 | Customer sends a booking request or quotation enquiry | `POST /api/bookings` | `bookings` (REQUESTED), `booking_status_history`, a notification for the vendor |
| 8 | Vendor receives the request | `GET /api/bookings?status=REQUESTED` (vendor) | read + notification |
| 9 | Vendor accepts, rejects or sends a quotation | `/accept`, `/reject`, `POST /bookings/{id}/quotations` | status change + history + a notification for the customer |
| 10 | Customer reviews the quotation | `GET /api/bookings/{id}` | read |
| 11 | Customer accepts the quotation | `POST /api/quotations/{id}/accept` | quotation ACCEPTED, others SUPERSEDED; booking ACCEPTED with `agreed_amount` set |
| 12 | Booking status updates | `/confirm` (vendor) | ACCEPTED → CONFIRMED, slot locked |
| 13–14 | Both dashboards show the booking | `GET /api/bookings` | read |
| 15 | Both parties track payment status | `POST /api/bookings/{id}/payments` | `payments` row; `payment_status` recalculated |

## Booking status state machine

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : customer sends request
  REQUESTED --> QUOTATION_SENT : vendor sends quotation
  REQUESTED --> ACCEPTED : vendor accepts at package price
  REQUESTED --> REJECTED : vendor rejects
  REQUESTED --> CANCELLED : customer withdraws
  QUOTATION_SENT --> QUOTATION_SENT : vendor revises quotation
  QUOTATION_SENT --> ACCEPTED : customer accepts quotation
  QUOTATION_SENT --> REJECTED : customer declines quotation
  QUOTATION_SENT --> CANCELLED : customer withdraws
  ACCEPTED --> CONFIRMED : vendor confirms slot (conflict-checked)
  ACCEPTED --> CANCELLED : either party
  CONFIRMED --> COMPLETED : vendor, on/after event date
  CONFIRMED --> CANCELLED : either party (cancellation policy)
  COMPLETED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

### Transition rules

| From | To | Who | Guard conditions |
|---|---|---|---|
| — | REQUESTED | Customer (owner or editor of the event; the booking is then theirs) | The event is PLANNING and not in the past.<br>The vendor is APPROVED and its account is not suspended.<br>A demo customer account books demo vendors only (403 `DEMO_BOOKING`).<br>The package belongs to the vendor and is active, and the guest count fits it.<br>The slot is in the future, not BLOCKED in `vendor_availability` (409 `VENDOR_UNAVAILABLE`) and doesn't overlap a CONFIRMED booking (409 `BOOKING_CONFLICT`).<br>The event has no other open request to the same vendor for the same package (409 `DUPLICATE_REQUEST`, also a partial unique index). At most 30 open requests per event |
| REQUESTED | QUOTATION_SENT | Vendor (owner) | amount ≥ 0, advance ≤ amount, valid_until ≥ today. Line items, if given, add up to the amount. At most 20 versions |
| QUOTATION_SENT | QUOTATION_SENT | Vendor | The new version supersedes the old one (only one SENT version at a time, also a partial unique index) |
| REQUESTED | ACCEPTED | Vendor | Agreed amount = the package estimate (the price, or price × guests). With no package price a quotation is needed (409 `QUOTATION_REQUIRED`). While a quotation waits for the customer, the vendor can't accept (409 `QUOTATION_PENDING`). The slot has no CONFIRMED overlap |
| QUOTATION_SENT | ACCEPTED | Customer | The quotation is the latest SENT version (409 `QUOTATION_NOT_OPEN`) and hasn't expired (409 `QUOTATION_EXPIRED`). Its amount and advance become the agreed ones |
| REQUESTED / QUOTATION_SENT | REJECTED | Vendor (reject) / Customer (decline quotation) | Needs a reason. After a decline the customer can send a new request |
| ACCEPTED | CONFIRMED | Vendor | The day isn't blocked. Concurrency-safe slot lock (below) |
| CONFIRMED | COMPLETED | Vendor | `now() >= start_at` (409 `TOO_EARLY_TO_COMPLETE`) |
| REQUESTED / QUOTATION_SENT | CANCELLED | Customer | Needs a reason. A vendor rejects instead (409 `USE_REJECT`) |
| ACCEPTED / CONFIRMED | CANCELLED | Customer or vendor | Needs a reason. Money already paid is returned as a REFUND record by the vendor |
| COMPLETED · REJECTED · CANCELLED | anything | — | **Terminal: always refused with 409 `INVALID_STATUS_TRANSITION`** |

The transition table is a single `EnumMap<BookingStatus, Set<BookingStatus>>` in `BookingStateMachine`. Unit tests check every pair of statuses, allowed and not allowed. Every move is written to `booking_status_history` with who made it and why.

## Payment status (calculated, never typed in by hand)

`payment_status` is recalculated in Java (`PaymentStatusCalculator`) after every payment change. It is never set by hand or by AI.
- Payments open once the booking is ACCEPTED (409 `PAYMENTS_NOT_OPEN` before that).
- A payment the **customer** records is RECORDED until the vendor confirms it (or marks it not received, FAILED). A payment the **vendor** records is CONFIRMED at once. Only CONFIRMED payments count.
- A refund is a new CONFIRMED `REFUND` row that points at the payment it returns (`refund_of_id`), never more than is left of it.
- Limits, so neither side can fill a booking for the other: up to 100 payment records that count (refunds and FAILED records don't, 409 `PAYMENT_LIMIT`); up to 20 of the customer's waiting for the vendor (409 `PAYMENTS_WAITING`); up to 20 refunds of one payment (409 `REFUND_LIMIT`). Each side can send up to 500 messages in a booking (409 `MESSAGES_SENT_LIMIT`).
- `paid` = sum of confirmed payments that aren't refunds; `refunded` = sum of refunds; `net` = paid − refunded. A payment that takes `net` above the agreed amount is refused (409 `OVERPAYMENT`).

Checked in this order:

| Condition | Status |
|---|---|
| `agreed_amount` is null or 0 | NOT_REQUIRED |
| The booking is CANCELLED or REJECTED and nothing was paid | NOT_REQUIRED |
| refunded > 0 and refunded ≥ paid | REFUNDED |
| net = 0 | PENDING |
| net ≥ agreed | FULLY_PAID |
| advance > 0 and net ≥ advance | ADVANCE_PAID |
| otherwise | PARTIALLY_PAID |

Payments are **records**: no money moves through Eventora, and no payment gateway is connected.

### Paying by UPI

A vendor can add the UPI ID they take payments at on their account page. While a customer can record a payment on one of that vendor's bookings, the booking page shows a **Pay by UPI** panel:
- the amount, starting at what is most likely due next (the advance, then the balance) and never more than is still open;
- a button that opens the customer's UPI app (`upi://pay`, on a phone) and a QR code to scan with one (on a computer), with the vendor's UPI ID, business name, the amount and `Eventora <booking ref>` filled in. The QR code is drawn in the browser, and nothing is sent anywhere to make it;
- after paying, **I've paid** opens the record form with the amount and UPI filled in, and the customer adds the UPI reference from their app. The payment is RECORDED, and the vendor confirms it once the money has reached them, as with any other payment.

Eventora never sees the money and can't check that it was paid: the vendor's confirmation is what counts. The panel says so, and asks the customer to check that the name their UPI app shows is the vendor's before paying.

Who sees the UPI ID: only the booking's customer, only while a payment can be recorded, and only when the vendor is approved, not suspended and not a demo. The vendor's public profile never shows it. Demo vendors can't have one (the API refuses it and a database `CHECK` backs that up), because anyone can sign in to a demo account and could point the payments at their own bank.

A new vendor stays PENDING, without the panel, until an admin approves them in the admin tools (`/admin/vendors`).

## Conflict prevention and concurrency

Several layers protect against double-booking:

1. **Application check:** when a request is sent, accepted or confirmed, check for any overlapping booking with `status = 'CONFIRMED'` (409 `BOOKING_CONFLICT`) and for a blocked `vendor_availability` day (409 `VENDOR_UNAVAILABLE`).
2. **Per-vendor serialisation:** `BookingService.confirm()` runs in one `@Transactional` block. It first runs `SELECT … FROM vendor_profiles WHERE id = ? FOR UPDATE`, so confirmations for the same vendor happen one at a time.
3. **Database guarantee:** the exclusion constraint
   `EXCLUDE USING gist (vendor_profile_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status = 'CONFIRMED')` (needs the `btree_gist` extension).
   Two overlapping CONFIRMED rows can't exist even if someone bypasses the application code. A violation (SQLSTATE `23P01`) is mapped to 409 `BOOKING_CONFLICT`.
4. **One change to a booking at a time:** every change first locks the booking's row (`SELECT … FOR UPDATE`) and then reads it, so it always works on the latest committed state, and a second change waits for the first. `bookings.version` (`@Version`) stays as a backstop: if a change ever got past the lock, it would get 409 `CONCURRENT_UPDATE` and the person would refresh.
5. **All-day bookings:** when no times are given, a booking covers 00:00 to 24:00 (IST) on its date.

**Integration tests (embedded PostgreSQL 17, `BookingConflictIntegrationTest`):**
- one after the other: the second overlapping confirmation gets 409 `BOOKING_CONFLICT`, and an adjacent slot is fine;
- two threads confirm overlapping bookings for the same vendor at the same moment; exactly one succeeds and the other gets 409;
- an SQL update that bypasses the services is refused by the exclusion constraint (`GlobalExceptionHandlerTest` checks the mapping to `BOOKING_CONFLICT`).

## Notifications raised by the workflow

In the app (`/api/notifications`), and by email too when the server sends emails and the person hasn't turned them off ([EMAIL.md](EMAIL.md)). No SMS or WhatsApp messages are sent.

| Event | Recipient |
|---|---|
| Request created | Vendor |
| Quotation sent or revised | Customer |
| Quotation accepted or declined by the customer | Vendor |
| Accepted, rejected, confirmed or completed by the vendor | Customer |
| Cancelled | The other party |
| Payment recorded by the customer | Vendor (to confirm) |
| Payment recorded or confirmed by the vendor, payment marked not received, refund | Customer |
| New message | The other party (one unread notification per booking at a time) |
| Event in 7 days and payment still pending (Phase 8 reminder job) | Customer |
