# Phase 5 API contract (vendor dashboard)

The Phase 5 frontend is built against this contract **before** the backend exists, as the user asked: frontend first, backend afterwards. Until the backend implements an endpoint, the page that needs it says so ("goes live with the next server update") instead of showing an error or pretending to work.

**Status: live.** Backend phase B2 built every endpoint in this file, so the studio pages now save for real. The "not live yet" handling below stays in the frontend for servers that are older than B2.

Conventions are the same as the rest of the API ([API.md](API.md)):
- JSON responses use the `{ success, data }` envelope; errors use `{ success: false, error: { code, message, fields } }`;
- money is in rupees as a JSON number with up to 2 decimals, and every money figure is worked out in Java, never in the browser or by AI;
- dates are `YYYY-MM-DD` in India time; instants are ISO-8601;
- `demo: true` marks DEMO DATA.

Where this file and the planning table in [API.md](API.md) differ, this file wins for Phase 5, and API.md will be brought in line when the backend is built. In particular:
- a review is created with `POST /api/reviews` (body has `bookingId`), not `POST /api/bookings/{id}/review`;
- a vendor's reply is `PUT /api/reviews/{id}/reply` (add or replace), not `POST`;
- `GET /api/vendors/me/reviews` is new;
- `VendorStats` has no "rating trend".
- the vendor's own calendar is `/api/vendors/me/calendar`, not `/api/vendors/me/availability`. The public `GET /api/vendors/{slug}/availability` would read `me` as a vendor name and answer "Vendor was not found.", which the frontend cannot tell apart from a real error.

Reporting a review stays as in API.md: `POST /api/reviews/{id}/flag` with `{ "reason" }`. It belongs to the Phase 7 moderation work and is not called by the Phase 5 pages.

How the frontend detects a missing endpoint: the backend answers an unmapped path with `404 NOT_FOUND` and the message "No endpoint matches this path.", and an unsupported method with `405 METHOD_NOT_ALLOWED`. Only those two answers are treated as "not live yet"; any other error is shown as an error.

Already live and used as they are:
- `GET /api/vendors/me` (dashboard summary);
- `GET /api/bookings` and the booking actions (requests, quotations, payments);
- `GET/POST /api/bookings/{id}/messages`, where each booking carries `unreadMessages`;
- `GET /api/vendors/{slug}/availability` (public busy days).

---

## 1. Business profile (vendor only)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/vendors/me/profile` | | `VendorProfileForm` |
| PUT | `/api/vendors/me/profile` | `VendorProfileRequest` | `VendorProfileForm` |

`VendorProfileForm`:

| Field | Type | Notes |
|---|---|---|
| `slug`, `verificationStatus`, `demo` | | read only |
| `businessName` | string, 2–120 | |
| `tagline` | string ≤ 160 or null | |
| `description` | string ≤ 4000 or null | |
| `city` | string, 2–80 | base city |
| `address` | string ≤ 300 or null | **private**, never on the public profile |
| `locationPrecision` | `AREA` or `EXACT` | how the point looked up from the address shows on maps; `AREA` (rounded) by default. See [MAPS.md](MAPS.md) |
| `phone` | string ≤ 20 or null | **private**; Indian mobile, 10 digits, optional +91 |
| `email` | string ≤ 254 or null | **private** business email |
| `website` | `https://` URL ≤ 300 or null | |
| `instagram` | handle ≤ 100 or null | without `@` |
| `yearsInBusiness` | 0–100 or null | |
| `primaryCategory` | `VendorCategory` | |
| `categories` | `VendorCategory[]` | includes the primary one; at most 6 |
| `serviceAreas` | string[] | cities other than the base city; at most 20, each ≤ 80 |
| `cancellationPolicy` | string ≤ 2000 or null | |
| `coverImageUrl` | string or null | read only; set from the photo gallery |
| `version` | number | optimistic locking |
| `updatedAt` | instant | |

`VendorProfileRequest` has the editable fields above, with `primaryCategory` and `categories` as category **codes**, plus `version`. `locationPrecision` is optional: left out or null, the current choice stays. A stale `version` gives `409 CONCURRENT_UPDATE`. Unknown category codes give `400 VALIDATION_FAILED` with field errors.

## 2. Photos (vendor only)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/vendors/me/media` | | `VendorMedia[]`, cover first, then newest |
| POST | `/api/vendors/me/media` | multipart: `file`, optional `caption` | `VendorMedia` |
| PATCH | `/api/vendors/me/media/{id}` | `{ caption }` | `VendorMedia` |
| POST | `/api/vendors/me/media/{id}/cover` | | `VendorMedia[]` |
| DELETE | `/api/vendors/me/media/{id}` | | `null` (200) |

`VendorMedia`: `id`, `url`, `caption` (≤ 140 or null), `cover` (boolean), `width`, `height` (null if unknown), `sizeBytes`, `createdAt`.

Rules:
- JPEG, PNG or WebP only, checked on the server by the file's content, not by its name;
- at most 5 MB a file and 24 photos a vendor;
- until an admin approves the business, at most 3 photos; a rejected or suspended vendor can't add photos (they can still change captions, pick the cover and delete);
- the server strips EXIF/GPS data and keeps the photo in the PostgreSQL database (table `media_blobs`), so no paid file storage is needed;
- a photo can be at most 12,000 pixels a side and 64 megapixels;
- all photos together are capped by `EVENTORA_MEDIA_MAX_TOTAL_MB` (300 MB by default), so a free database never fills up;
- of that, the photos of vendors still waiting for approval may take at most `EVENTORA_MEDIA_WAITING_MAX_TOTAL_MB` (50 MB by default, never more than the total), so new accounts can't use up the space approved vendors need. Rejected and suspended vendors' photos don't count toward it;
- the first photo becomes the cover; deleting the cover promotes the next one.

Errors:
- `413 FILE_TOO_LARGE` and `415 UNSUPPORTED_MEDIA_TYPE`;
- `400 IMAGE_TOO_LARGE` (too many pixels) and `400 UPLOAD_FAILED` (the file did not arrive whole or can't be read);
- `409 MEDIA_LIMIT` (24 photos already) and `409 MEDIA_STORAGE_FULL` (the server-wide cap is reached);
- `409 MEDIA_LIMIT_UNTIL_APPROVED` (3 photos already while waiting for approval), `409 MEDIA_WAITING_STORAGE_FULL` (the pool for vendors waiting for approval is full) and `409 MEDIA_NOT_ALLOWED` (the vendor is rejected or suspended).

`GET /api/media/{id}` serves the photo file to anyone, with an `ETag` and a long cache.

## 3. Services and packages (vendor only)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/vendors/me/services` | | `MyService[]` (all, active and paused) |
| POST | `/api/services` | `ServiceRequest` | `MyService` |
| PUT | `/api/services/{id}` | `ServiceRequest` | `MyService` |
| DELETE | `/api/services/{id}` | | `null` (200) |
| POST | `/api/packages` | `PackageRequest` | `MyPackage` |
| PUT | `/api/packages/{id}` | `PackageRequest` | `MyPackage` |
| DELETE | `/api/packages/{id}` | | `null` (200) |

- `MyService`: `id`, `title`, `description`, `category` (`VendorCategory`), `active`, `packages: MyPackage[]`.
- `MyPackage`: the public `VendorPackage` fields, plus `active`.
- `ServiceRequest`: `title` (2–120), `description` (≤ 2000 or null), `categoryCode` (one of the vendor's own categories), `active`.
- `PackageRequest`:
  - `serviceId`;
  - `name` (2–120) and `description` (≤ 2000 or null);
  - `price` (1–100,000,000) and `priceUnit` (`FIXED`, `PER_GUEST`, `PER_HOUR` or `PER_DAY`);
  - `minGuests` and `maxGuests` (1–100,000, min ≤ max, or null);
  - `durationHours` (0.5–999.5 in steps of 0.5, or null);
  - `inclusions` (≤ 20 items, each ≤ 120);
  - `extraCharges` (≤ 1000 or null) and `cancellationPolicy` (≤ 2000 or null);
  - `active`.

Limits: at most 20 services a vendor and 12 packages a service (`409 SERVICES_LIMIT`, `409 PACKAGES_LIMIT`).

Deleting a package or service that any booking refers to is refused with `409 PACKAGE_IN_USE` or `409 SERVICE_IN_USE`. The vendor pauses it instead (`active: false`). Bookings keep a snapshot of the package name and price, so editing a package never changes an existing booking.

The vendor's `startingPrice` and `startingPriceUnit` are recalculated from the active packages after every change.

## 4. Calendar (vendor only)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/vendors/me/calendar?from&to` | | `{ from, to, days: MyBusyDay[] }` (at most 93 days) |
| PUT | `/api/vendors/me/calendar/{date}` | `{ note }` | `MyBusyDay` |
| DELETE | `/api/vendors/me/calendar/{date}` | | `null` (200) |

- `MyBusyDay` is the public `BusyDay` (`date`, `blocked`, `booked: BusySlot[]`) plus `note` (≤ 200 or null). The note is private to the vendor.
- Days are keyed by date (the table already has a unique key on vendor and day), so blocking and unblocking can be repeated safely.
- Past days can't be blocked (`400 VALIDATION_FAILED`).
- A blocked day refuses new requests and confirmations; existing confirmed bookings stay.

## 5. Earnings and numbers (vendor only)

`GET /api/vendors/me/stats?year=YYYY` returns `VendorStats`:

| Field | Meaning |
|---|---|
| `year` | the year asked for (default: the current year) |
| `totals.bookedValue` | the sum of `agreedAmount` over CONFIRMED and COMPLETED bookings whose date falls in the year |
| `totals.received` | confirmed payments minus refunds, by confirmation date in the year |
| `totals.outstanding` | the sum of `balanceDue` over CONFIRMED and COMPLETED bookings in the year |
| `totals.refunded` | refunds in the year |
| `months[]` | 12 entries `{ month: "YYYY-MM", bookedValue, received }` |
| `pipeline` | booking counts by status for bookings created in the year: `requested`, `quoted`, `accepted`, `confirmed`, `completed`, `cancelled`, `rejected` |
| `conversionRate` | (confirmed + completed) ÷ (all requests that got an answer), 0–1, or null when there are none |
| `averageBookingValue` | `bookedValue` ÷ number of confirmed and completed bookings, or null |
| `rating` | `{ average, count }` from the reviews that are shown (not hidden) |
| `demo` | true when any booking counted is DEMO DATA |

Eventora takes no money: payments are records, and customers pay vendors directly (for example by UPI). The page says so.

## 6. Verified reviews

| Method | Path | Who | Body | Returns |
|---|---|---|---|---|
| GET | `/api/vendors/{slug}/reviews?page&size` | public | | `ReviewPage` |
| GET | `/api/vendors/me/reviews?page&size` | vendor | | `ReviewPage` |
| POST | `/api/reviews` | customer | `ReviewRequest` | `Review` |
| PUT | `/api/reviews/{id}/reply` | vendor | `{ body }` | `Review` |

- `Review`:
  - `id` and `rating` (1–5);
  - `title` (≤ 80 or null) and `body` (20–2000);
  - `customerName` (first name and initial, e.g. "Asha V."), `eventTypeName` and `eventMonth` (`YYYY-MM`);
  - `eventType`: the listed event type's code (e.g. `sangeet`), or null when the event used its own type name. The page shows the name in the reader's language from this code, and `eventTypeName` as written when it is null;
  - `verified`, which is always true: a review can only come from a COMPLETED booking;
  - `createdAt`, `reply` (`{ body, createdAt, updatedAt }` or null) and `demo`.
- `ReviewPage`:
  - `summary`: `average` (null with no reviews), `count`, and `distribution` (`[{ stars, count }]` for 5 down to 1);
  - `reviews`: a normal `Page<Review>`.
- `ReviewRequest`: `bookingId`, `rating`, `title`, `body`. Only the booking's customer can review, only once, and only after it is COMPLETED (`409 REVIEW_NOT_ALLOWED`, `409 ALREADY_REVIEWED`).
- The booking's `actions` list includes `REVIEW` while the customer may still review. The booking page shows the review form only then.
- The vendor's `ratingAvg` and `reviewCount` are updated in the same transaction as the review.
- The reply is at most 1000 characters. Sending it again replaces the old reply.
- A review's status is `PUBLISHED`, `FLAGGED` (reported to admins and still shown) or `HIDDEN` (by an admin, and not shown). Hidden reviews leave the rating and the count.
- Reporting a review to admins, and hiding it, arrive in Phase 7.
