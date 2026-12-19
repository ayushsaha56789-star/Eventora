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
| — | REQUESTED | Customer (OWNER or EDITOR of the event) | The vendor is APPROVED.<br>The package belongs to the vendor and is active.<br>The slot is in the future and not BLOCKED in `vendor_availability`.<br>The same event has no other open request for the same package |
| REQUESTED | QUOTATION_SENT | Vendor (owner) | amount ≥ 0, advance ≤ amount, valid_until ≥ today |
| QUOTATION_SENT | QUOTATION_SENT | Vendor | The new version supersedes the old one |
| REQUESTED | ACCEPTED | Vendor | Agreed amount = package price. The slot has no CONFIRMED overlap |
| QUOTATION_SENT | ACCEPTED | Customer | The quotation is the latest SENT version and hasn't expired |
| REQUESTED / QUOTATION_SENT | REJECTED | Vendor (reject) / Customer (decline quotation) | Needs a reason |
| ACCEPTED | CONFIRMED | Vendor | Concurrency-safe slot lock (below) |
| CONFIRMED | COMPLETED | Vendor | `now() >= start_at` |
| REQUESTED / QUOTATION_SENT / ACCEPTED / CONFIRMED | CANCELLED | Customer or vendor | Needs a reason. CONFIRMED with payments → refund handled as a Payment REFUND |
| COMPLETED · REJECTED · CANCELLED | anything | — | **Terminal: always refused with 409 `INVALID_STATUS_TRANSITION`** |

The transition table is a single `EnumMap<BookingStatus, Set<BookingStatus>>`. Unit tests check every pair of statuses, allowed and not allowed.

## Payment status (calculated, never typed in by hand)

`payment_status` is recalculated in Java after every payment is recorded.
- `paid` = sum of CONFIRMED payments that aren't refunds.
- `refunded` = sum of REFUND payments.

| Condition | Status |
|---|---|
| `agreed_amount` is null or 0 | NOT_REQUIRED |
| refunded > 0 and refunded ≥ paid | REFUNDED |
| paid = 0 | PENDING |
| paid ≥ agreed | FULLY_PAID |
| advance > 0 and paid ≥ advance, but paid < agreed | ADVANCE_PAID |
| 0 < paid < agreed (advance not reached, or no advance defined) | PARTIALLY_PAID |

Payments are **simulated records**, for example "UPI — recorded by vendor". No money moves. Razorpay test mode can be added later as one more payment method.

## Conflict prevention and concurrency

Several layers protect against double-booking:

1. **Application check:** before ACCEPTED or CONFIRMED, check for any overlapping booking with `status = 'CONFIRMED'` and for any blocked `vendor_availability` row. A conflict is reported as 409 `BOOKING_CONFLICT`, and the response says which slot is taken.
2. **Per-vendor serialisation:** `BookingService.confirm()` runs in one `@Transactional` block. It first runs `SELECT … FROM vendor_profiles WHERE id = ? FOR UPDATE`, so confirmations for the same vendor happen one at a time.
3. **Database guarantee:** the exclusion constraint
   `EXCLUDE USING gist (vendor_profile_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status = 'CONFIRMED')` (needs the `btree_gist` extension).
   Two overlapping CONFIRMED rows can't exist even if someone bypasses the application code. A violation (SQLSTATE `23P01`) is mapped to 409 `BOOKING_CONFLICT`.
4. **Optimistic locking:** `bookings.version` (`@Version`). If two people change the same booking at the same moment, one of them gets 409 `CONCURRENT_UPDATE` and must refresh.
5. **All-day bookings:** when no times are given, a booking covers 00:00 to 24:00 (IST) on its date.

**Integration tests (embedded PostgreSQL 17):** two threads confirm overlapping bookings for the same vendor; exactly one succeeds and the other gets 409.

## Notifications raised by the workflow

| Event | Recipient |
|---|---|
| Request created | Vendor |
| Quotation sent / revised | Customer |
| Accepted / rejected / confirmed / completed / cancelled | The other party |
| Payment recorded | Both |
| Event in 7 days and payment still pending (Phase 8 reminder job) | Customer |
