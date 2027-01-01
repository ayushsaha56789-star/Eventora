# Backend plan

How the rest of the Eventora server gets built. The frontend is finished for all nine product phases, and each page already knows the API it needs. This plan builds that API, phase by phase, so that every page that now says "not available on this server yet" starts working.

The designed version of this plan, and the architecture document it builds on, are rendered as PDFs from `docs/reports/src/` (that folder is not committed). The decisions behind the design are in [ARCHITECTURE.md](ARCHITECTURE.md), and the tables are in [DATABASE.md](DATABASE.md).

## Ground rules for every phase

- **Free of cost.** No paid service, library or plan. Every outside service is optional, off by default, and has a working fallback.
- **The frontend contract wins.** The shapes are in `frontend/src/app/core/api/*.models.ts`, the paths in `*-api.ts`, and the prose in [API.md](API.md) and [PHASE5_API.md](PHASE5_API.md). Where the backend has to differ, the contract document is changed in the same commit and the reason is written down.
- **The same structure as now.** A feature package with a controller, service and repository. DTOs are records. One Flyway migration per phase. Hibernate only checks the schema (`ddl-auto=validate`).
- **Rules live in Java.** Money is `BigDecimal` and is worked out on the server. Access is checked in the service, not only in the URL rules. Someone else's record answers 404, as if it did not exist.
- **Database checks as the last line.** `CHECK`, `UNIQUE` and foreign keys back up every rule that can be written in SQL.
- **Both languages.** Every message the server writes has an English and a Hindi text in `i18n/*.properties`, chosen by `Accept-Language`.
- **Tests first-class.** Integration tests run against a real embedded PostgreSQL. Each endpoint is tested for success, validation, the wrong role, someone else's record, and each business rule.
- **Done means pushed.** A phase ends with `./mvnw verify` green, the docs updated (API.md status column, PROGRESS.md, README), one commit, and a push to `main`.

## Where we are

| | |
|---|---|
| Live on `main` | Phases 0–8 and follow-ups 1–5: identity, catalog, vendors, favourites, events, bookings, quotations, payment records, booking chat, notifications, emails, UPI, deployment settings, the planning tools (budget, expenses, checklist, guests, RSVP, invitation, calendar files), the vendor studio and verified reviews (B2), the admin tools, review moderation and complaints (B3), planning together (B4), map pins (B5), the AI assistant (B6) and the final checks (B7): changing the password, the security review and its fixes, the dependency audit and the 512 MB check. **157 endpoints**, migrations V1–V17. 555 backend tests |
| Next | Every backend phase is done. Deploying is the user's call ([DEPLOYMENT.md](DEPLOYMENT.md)), and the open findings are in [SECURITY.md](SECURITY.md#open), mainly confirming email addresses |

## The phases at a glance

| Phase | Product phase | What it adds | Endpoints | Migration |
|---|---|---|---|---|
| B0 | – | This plan and the architecture document | 0 | – |
| B1 ✓ | 4 · Planning tools | Ship the parked budget, checklist, guest and RSVP work (done) | 29 | V7 |
| B2 ✓ | 5 · Vendor studio | Profile, photos, services and packages, calendar, earnings, verified reviews (done) | 23 | V12 |
| B3 ✓ | 7 · Admin and complaints | Users, vendor checks, categories, monitoring, moderation, complaints, reports, settings, activity log (done) | 33 | V13, V17 (security follow-up) |
| B4 ✓ | 8 · Planning together | Event team and invitations, shortlist with votes, who paid (done) | 13 | V14 |
| B5 ✓ | 8 · Maps | Vendor location from the address, map pins (done) | 1 (+1 field) | V15 |
| B6 ✓ | 6 · AI assistant | Optional free AI with fallbacks, a daily quota, saved conversations (done) | 7 | V16 |
| B7 ✓ | 9 · Final checks | Browser tests against the real server, security review, demo data, the password change, docs (done) | 1 | – |

The order follows the dependencies:
- B3's review moderation needs B2's reviews.
- B4's "who paid" needs B1's expenses.
- B6's answers use B1's budget, B2's packages and B4's team.

---

## B0 · Documents

**Goal.** One picture of the system and one plan, before more code.

- `Eventora-Architecture.pdf`: the system, the layers, a request from end to end, security, the data model, the booking states, the frontend, hosting and quality.
- `Eventora-Backend-Plan.pdf` and this file: the phases below.

**Done when** both PDFs are rendered and checked page by page, and this file is on `main`.

---

## B1 · Planning tools (product phase 4) · done

**Goal.** Ship the parked work. The planning pages (budget, checklist, guests, invitation, RSVP) then work against the real server.

**Endpoints (29), all under `/api`:**

| Method | Path | Who |
|---|---|---|
| GET · PUT | `/events/{id}/budget` | member · owner/editor |
| GET | `/events/{id}/budget/suggestion` | member |
| GET | `/events/{id}/budget/export.csv` | member |
| GET · POST | `/events/{id}/expenses` | member · owner/editor |
| PUT · DELETE | `/events/{id}/expenses/{expenseId}` | owner/editor |
| GET · POST | `/events/{id}/tasks` | member · owner/editor |
| POST | `/events/{id}/tasks/suggested` | owner/editor |
| PUT · DELETE | `/events/{id}/tasks/{taskId}` | owner/editor |
| PUT | `/events/{id}/tasks/{taskId}/done` | owner/editor |
| GET | `/events/{id}/calendar.ics` | member |
| GET · POST | `/events/{id}/guests` | member · owner/editor |
| GET | `/events/{id}/guests/summary` | member |
| POST | `/events/{id}/guests/bulk` | owner/editor |
| PUT · DELETE | `/events/{id}/guests/{guestId}` | owner/editor |
| POST | `/events/{id}/guests/{guestId}/new-link` | owner/editor |
| PUT | `/events/{id}/guests/{guestId}/rsvp` · `/invited` | owner/editor |
| GET · PUT | `/events/{id}/invitation` | member · owner/editor |
| GET · POST | `/rsvp/{token}` | public, rate limited |
| GET | `/rsvp/{token}/calendar.ics` | public |

`GET /api/bookings` also gains `?eventId=` for the event overview.

**Database.** `V7__planning_tools.sql`: `budget_categories`, `expenses`, `tasks`, `guests`, `invitations`.

**Rules.**
- Budget lines and expenses are rupees with 2 decimals. The paid amount is never more than the amount.
- RSVP links are 32 random bytes (43 characters). They are stored as they are, so the host can copy a guest's link again; a new link ends the old one.
- The public RSVP page has a fixed-window limit per client address: 120 views and 30 replies in 10 minutes, then `429` with `Retry-After`.
- A bulk guest import saves all lines or none, and an error names the line as `guests[i].field`.
- Calendar files use India time. The guest's file is in the guest's language.

**Finished in B1.**
1. Every response checked against `planning.models.ts`, field by field, with the enums, limits and error codes.
2. The phase 4 rows of API.md now show the real paths, in one "Planning tools" section.
3. PROGRESS.md and README updated.
4. The `?eventId=` change committed together with the rest.
5. A browser test of the main path: budget and its CSV, checklist, a guest, and the guest's reply on the public RSVP page.

**Tests.** Budget, expenses, tasks, guests, RSVP limits, calendar files and the `FixedWindowLimiter`. 246 backend tests pass.

**Done when** `./mvnw verify` is green, the docs match the code, and the commit is on `main`.

---

## B2 · Vendor studio (product phase 5) · done

**Goal.** A vendor runs their business page from the studio: profile, photos, services and packages, calendar, earnings and reviews. Customers can review a completed booking. The full contract is in [PHASE5_API.md](PHASE5_API.md).

**Endpoints (23):**

| Area | Method and path |
|---|---|
| Profile | `GET · PUT /api/vendors/me/profile` |
| Photos | `GET · POST /api/vendors/me/media`, `PATCH · DELETE /api/vendors/me/media/{id}`, `POST /api/vendors/me/media/{id}/cover`, `GET /api/media/{id}` (public image bytes) |
| Services | `GET /api/vendors/me/services`, `POST /api/services`, `PUT · DELETE /api/services/{id}` |
| Packages | `POST /api/packages`, `PUT · DELETE /api/packages/{id}` |
| Calendar | `GET /api/vendors/me/calendar?from&to`, `PUT · DELETE /api/vendors/me/calendar/{date}` |
| Earnings | `GET /api/vendors/me/stats?year=` |
| Reviews | `GET /api/vendors/{slug}/reviews`, `GET /api/vendors/me/reviews`, `POST /api/reviews`, `PUT /api/reviews/{id}/reply` |

**Database.** `V12__vendor_studio.sql`:
- `media_blobs`: the image bytes (`bytea`), read and written only through `MediaStorage`.
- `vendor_media`: type, size, width, height, caption, cover flag and SHA-256 of each photo, with at most one cover a vendor.
- `reviews`: one per booking, rating 1–5, status `PUBLISHED`, `FLAGGED` (reported, still shown) or `HIDDEN`, and the reply.
- `payments.confirmed_at`: when a payment was confirmed, so "Received" counts it on that day.
- `vendor_profiles` already has the profile columns and `vendor_availability` already has `note`, so they only gain checks where needed.

**Photos, free and safe.**
- **Stored in PostgreSQL**, behind a `MediaStorage` interface. Why:
  - the free web service loses its own files on every restart or sleep;
  - free object storage needs a card on file.
  - PHASE5_API.md said "stores files locally"; it now says "in the database".
- **The type is checked by the file's first bytes**, not its name: JPEG, PNG or WebP only.
  - At most 5 MB a file and 24 photos a vendor (3 until an admin approves the business).
  - A platform-wide cap (setting `eventora.media.max-total-mb`, default 300) keeps the free 1 GB database safe. When the cap is reached, the answer is `409 MEDIA_STORAGE_FULL`.
- **EXIF and GPS are stripped at byte level.** Java's ImageIO cannot write WebP, so the server removes:
  - JPEG `APP1`/`APP13` segments;
  - PNG `eXIf`, `tEXt`, `iTXt` and `zTXt` chunks;
  - the WebP `EXIF` and `XMP ` chunks.

  The pixels are never re-encoded.
- `GET /api/media/{id}` serves the image with `Cache-Control: public, max-age=31536000, immutable` and an `ETag`. A changed photo gets a new id, so the cache never shows an old one.
- The first photo becomes the cover, and deleting the cover promotes the next one. `cover_image_url` follows.

**Other rules.**
- Profile: optimistic locking with `version` (`409 CONCURRENT_UPDATE`); at most 6 categories and 20 service areas. Phone, email and address stay private. A changed address is looked up again, as [MAPS.md](MAPS.md) describes. The same form sets B5's optional `locationPrecision` (`AREA` or `EXACT`); left out, the current choice stays.
- Services and packages:
  - at most 20 services and 12 packages a service;
  - a package or service that a booking uses can be paused, not deleted (`409 PACKAGE_IN_USE`, `SERVICE_IN_USE`);
  - the starting price is recalculated after every change.
- Calendar: at most 93 days a request. Past days can't be blocked. Blocking is idempotent.
- Earnings: worked out in Java from bookings and payment records, as PHASE5_API.md §5 says. `demo` is true if any counted booking is sample data.
- Reviews:
  - only the booking's customer, only after COMPLETED, and only once (`409 REVIEW_NOT_ALLOWED`, `ALREADY_REVIEWED`);
  - the booking's `actions` gain `REVIEW` while a review is possible;
  - `rating_avg` and `review_count` change in the same transaction;
  - a reply is at most 1,000 characters, and sending it again replaces it.

**Tests.**
- Upload with a renamed `.exe`, a 6 MB file, the 25th photo and the storage cap.
- An image with GPS EXIF comes back without it.
- Cover promotion, package-in-use refusal and starting-price updates.
- Stats sums against hand-worked numbers.
- The review rules, including two customers and a vendor trying someone else's review.

**Done when** every studio page and the review form work against the server, and PHASE5_API.md matches.

**What was built.** All 23 endpoints, as PHASE5_API.md describes. Tests:
- 24 new backend tests (349 in total pass): the type read from the bytes, metadata removed from JPEG, PNG and WebP, the pixel limits, the 24-photo limit, the storage cap, cover moves, the profile's stale-save refusal, service and package limits, what bookings use, the starting price, blocked days with notes, the earnings sums against stored bookings and payments, and the review rules (once, only after COMPLETED, only the vendor replies; hidden reviews leave the list and the rating, flagged ones stay).
- A browser test of the main path: a new vendor saves a tagline, adds a service and a package, uploads a photo, blocks a day, and opens earnings and reviews, each checked after a reload. A review needs a completed booking in the past, so the backend tests cover it.
- 1,122 frontend unit tests pass.

---

## B3 · Admin and complaints (product phase 7) · done

**Goal.** Admins can run the platform, and customers and vendors can raise complaints. The full contract is in [API.md § /api/admin](API.md#apiadmin) and `admin.models.ts`.

**Endpoints (33):**

| Area | Method and path |
|---|---|
| Users | `GET /api/admin/users`, `PATCH /api/admin/users/{id}/status` |
| Vendors | `GET /api/admin/vendors`, `GET /api/admin/vendors/{id}`, `POST …/{id}/approve` · `/reject` · `/suspend` · `/reinstate` |
| Categories | `GET · POST /api/admin/categories/events` · `/vendors`, `PUT · DELETE …/{id}` (8) |
| Monitoring | `GET /api/admin/bookings`, `GET /api/admin/payments` |
| Reviews | `GET /api/admin/reviews`, `PATCH /api/admin/reviews/{id}/status`, `POST /api/reviews/{id}/flag` |
| Complaints | `GET /api/admin/complaints`, `PATCH /api/admin/complaints/{id}`, `POST /api/complaints`, `GET /api/complaints/mine` |
| Reports | `GET /api/admin/reports/signups` · `/bookings` · `/revenue` · `/categories` · `/cities` |
| Settings and log | `GET · PUT /api/admin/settings`, `GET /api/admin/activity-logs` |

**Database.** `V13__admin_tools.sql`: `complaints`, `review_reports`, `platform_settings` (seeded keys) and `admin_activity_logs`.

**Rules.**
- Vendor verification is its own small state machine: `PENDING → APPROVED · REJECTED`, `REJECTED → APPROVED`, `APPROVED → SUSPENDED`, `SUSPENDED → APPROVED` (reinstate). Any other move is `409 INVALID_VERIFICATION_TRANSITION`.
- Every row carries `actions`, the moves allowed right now.
- An admin can't suspend themselves (`409 CANNOT_CHANGE_SELF`).
- A suspended user's refresh tokens are revoked, and every request reads the account again, so a suspended user is refused from the next request (`403 ACCOUNT_SUSPENDED`).
- Reasons and notes are 3–500 characters, and are required where API.md says so.
- Every admin change writes an activity-log row in the same transaction, with the action code, target and a flat `details` object. The IP address is the request's address, which behind a proxy such as Render's comes from its forwarded header (see [DEPLOYMENT.md](DEPLOYMENT.md)).
- A category in use can't be deleted (`409 CATEGORY_IN_USE`), and codes are unique (`409 CATEGORY_CODE_TAKEN`).
- Reviews: a customer or vendor reports a review once (`409 ALREADY_REPORTED`), never their own. A report turns a published review `FLAGGED`, which is still shown. Publishing or hiding it (hiding needs a note) resolves its reports and works the vendor's rating out again in the same transaction.
- Complaints:
  - `TAKE` assigns one to the admin and moves it from `OPEN` to `IN_REVIEW`;
  - `RESOLVE` (with the resolution) or `CLOSE` ends it, and `REOPEN` brings it back to `OPEN`;
  - a `bookingId` must be one of the user's own bookings.
- Reports:
  - grouped in SQL by India-time month, over `months` (1–24);
  - `excludeDemo=true` leaves sample rows out, and each report returns `demoRows`;
  - revenue is recorded payments, because no money moves through Eventora.
- Settings are typed (`BOOLEAN`, `NUMBER`, `TEXT`) with limits. Unknown keys give `400 SETTING_UNKNOWN`, and wrong values give `400 SETTING_INVALID`, with the key in `fields`. `ai.dailyLimit` is B6's daily limit, through the `AiDailyLimit` bean `SettingsAiDailyLimit`; `EVENTORA_AI_DAILY_LIMIT=0` still keeps the model off.

**Tests.**
- Each verification move and each refused move.
- Self-suspension, and the signed-out check after suspension.
- The activity row for every action.
- Report numbers on a fixed data set, with and without demo rows.
- A non-admin gets 403 on every `/api/admin/**` path, through a test that walks all of them.

**Done when** every `/admin/*` page and both complaint pages work against the server.

---

## B4 · Planning together (product phase 8) · done

**Goal.** An owner invites family and friends to plan with them. Members vote on a shortlist and record who paid. The shapes are in `team.models.ts`.

**Endpoints (13):**

| Area | Method and path |
|---|---|
| Team | `GET · POST /api/events/{id}/members`, `PATCH · DELETE /api/events/{id}/members/{memberId}`, `POST /api/events/{id}/members/{memberId}/link` |
| Invite link | `GET /api/events/invites/{token}`, `POST …/accept`, `POST …/decline` |
| Shortlist | `GET · POST /api/events/{id}/shortlist`, `DELETE …/{itemId}`, `POST …/{itemId}/vote` |
| Who paid | `PUT /api/events/{id}/expenses/{expenseId}/paid-by` |

**Database.** `V14__planning_together.sql`:
- `event_members` exists already (V6). It swaps its plain `invite_token` for `invite_token_hash`, and gains `invited_at`, `invite_expires_at` and `responded_at`, with checks that keep invitations consistent.
- New tables: `shortlist_items` (one row per vendor and package on an event), and `shortlist_votes` (one vote per member and item).
- `expenses` gains `paid_by_member_id` and `paid_by_name`. Neither the payer nor whoever added an option is a foreign key, so the record stays when they leave.

**Rules.**
- Roles: `OWNER` (exactly one, never removed), `EDITOR` and `VIEWER`.
  - Only the owner manages the team.
  - Editors change plans, and viewers read.
- An invite token is 32 random bytes, sent once. Only its SHA-256 is stored.
  - It lasts 14 days, and a new link ends the old one.
  - It is accepted only by a signed-in customer whose email matches the invitation (403 `INVITE_EMAIL_MISMATCH`). The link's page masks the address, so the person knows which account to use. Email addresses aren't confirmed, though, so whoever registers the invited address first can accept a forwarded link: send it only to the person invited (open in [SECURITY.md](SECURITY.md)).
  - A closed invite answers with the reason: `ACCEPTED`, `DECLINED`, `EXPIRED` or `EVENT_CLOSED`.
- At most 20 members an event, and 50 shortlist items.
- Voting again with the same vote changes nothing, and a `null` vote takes it back.
- The payer must be an accepted member.
- No invitation email is sent: the owner copies the link, shown once, and shares it. The owner gets an in-app notification when someone joins or declines.

**Tests.**
- Each role on each endpoint.
- An expired token, a reused token and a token after a new link.
- Vote counts under two members voting at once.
- The paid-by member leaving the event.

**Done when** the Team tab, the invite page, the shortlist and "who paid" work against the server.

---

## B5 · Maps (product phase 8) · done

**Goal.** Vendor pages show where the business is, without ever showing a home address. The contract is in [API.md, "Vendor location"](API.md).

**Endpoints.**
- `GET /api/vendors/{slug}` gains `location: { latitude, longitude, precision: EXACT | AREA }`.
- New: `GET /api/vendors/map?bbox=west,south,east,north`, which takes the same filters as `/api/vendors`.

**Database.** `V15__vendor_location.sql` adds `location_precision` (`AREA` by default), `geocoded_at` and `geocode_query_hash` to `vendor_profiles`. Latitude and longitude exist already.

**Rules.**
- Geocoding uses OpenStreetMap Nominatim. It is free, but its usage policy asks for care:
  - it is off unless `EVENTORA_GEOCODING_ENABLED=true`;
  - at most one request a second, from one queue;
  - an identifying User-Agent and no personal data;
  - once per address change, with the result cached in the database.
- `AREA` is rounded to 0.01° (about 1 km). `EXACT` is shown only when the vendor picks it.
- The choice is one optional field, `locationPrecision`, on the studio profile form (added on top of B2; see [MAPS.md](MAPS.md)).
- With geocoding off, `location` is null. The map shows the city area and says so, as it does today.
- `bbox` is checked: four numbers in range, and at most 5° across. The result is at most 200 pins.

**Tests.**
- The rounding.
- No coordinates leak while `precision` is unset.
- The 1-request-a-second queue, using a fake clock and a stub server.
- `bbox` validation.

**Done when** the vendor page map and the results map use server locations.

---

## B6 · AI assistant (product phase 6) · done

_Done on 2026-12-30. What was built is in [PROGRESS.md](PROGRESS.md#backend-phases-b0-to-b7); the contract is in [API.md](API.md#apiai)._

**Goal.** Customers can ask for help planning. It works with no AI at all, and gets better with a free AI key. The contract is in [API.md § /api/ai](API.md#apiai) and `ai.models.ts`.

**Endpoints (7):**
- `GET /api/ai/status`
- `POST /api/ai/chat`
- `POST /api/ai/actions/{action}`
- `GET /api/ai/conversations`, `GET · DELETE /api/ai/conversations/{id}`
- `POST /api/ai/messages/{id}/apply`

**Database.** `V16__ai_assistant.sql`: `ai_conversations`, `ai_messages` (role, content, action, result JSON, source `AI`/`FALLBACK`, applied time) and a daily usage count per user.

**Rules.**
- **Free only.** The model is Google Gemini on its free tier, with a key from Google AI Studio (no card), set as `GEMINI_API_KEY`.
  - With no key, `state` is `NOT_CONFIGURED`. Free chat is off, and every action answers from a built-in fallback (`source: FALLBACK`).
  - The free tier's own rate limits are respected, and a 429 from Google becomes `QUOTA_USED`.
- **No personal data is sent.** The model gets the event type, city, date, guest count and budget figures, never names, emails, phones or addresses.
- **Java owns the facts.**
  - Money in `BUDGET` and `BUDGET_EXPLANATION` comes from B1's budget service.
  - `VENDORS` picks are real approved vendors from the catalog, and the model only writes the reason.
  - Every model answer is parsed as JSON against a schema, and is never shown half-parsed. A bad chat answer is `502 AI_BAD_RESPONSE`; a quick tool uses its built-in answer instead.
- A daily quota per user (default 20, `EVENTORA_AI_DAILY_LIMIT`) gives `429 AI_QUOTA_EXCEEDED`, with `resetsAt` at India midnight. It is read through an `AiDailyLimit` bean, which B3 supplies from the platform setting `ai.dailyLimit` (`EVENTORA_AI_DAILY_LIMIT=0` still keeps the model off).
- Applying a `CHECKLIST` answer adds its tasks once (`409 AI_ALREADY_APPLIED`), and only for an event editor.
- Conversations are private to their owner (404 otherwise). The user can delete one.

**Tests.**
- Every action with the model off: fallback answers.
- With a stub model server:
  - a good answer;
  - a bad answer, which gives a 502;
  - a 429 from the model.
- The quota boundary and India midnight.
- The apply-once rule.
- No personal fields in the model request.

**Done when** the assistant page works with no key, and also with a free key.

---

## B7 · Final checks (product phase 9) · done

_Done on 2026-12-30. What was found and fixed is in [SECURITY.md](SECURITY.md#the-b7-review) and [PROGRESS.md](PROGRESS.md#backend-phases-b0-to-b7)._

**Goal.** Prove the whole product works together and is safe to put online for free.

- **Browser tests against the real server.** The Playwright suite runs against the Docker image with the database, not only against mocks. Each new page from B1–B6 gets at least one test of its main path (done: all 66 pass against the real backend and PostgreSQL, started with `./mvnw spring-boot:test-run`).
- **Security review.** For each module:
  - access checks on every endpoint;
  - rate limits on sign-in, RSVP, invites, complaints and AI;
  - upload checks;
  - headers;
  - dependency audit (`./mvnw dependency-check` is free).

  The findings and fixes go in [SECURITY.md](SECURITY.md) (done: request bodies, sign-ups and sign-ins per address, uploads, photo space, caps under parallel requests, and the AI assistant's waiting places, timeout, counting and privacy were fixed, with tests. No frontend or backend dependency has a known vulnerability).
- **Demo data** for the new modules, shown as DEMO DATA (done). Their tables have no `is_demo` column, so their rows count as demo through the demo event and the demo accounts.
- **Changing the password** (`PUT /api/users/me/password`, done): the one API.md row still marked planned. It needs the current password, ends every other sign-in and keeps this device signed in.
- **Memory on 512 MB.** Check the container under the free plan's limits: heap settings, connection pool size and the CDS archive (done: the heap is 40% and no photo-sized buffer is kept per thread, so the heaviest case measured stayed at 436 MB).
- **Docs.** API.md has every row ✅. PROGRESS.md, README and DEPLOYMENT.md are final, and both PDFs are updated (done).
- **Deployment stays the user's call.** Everything is prepared, and nothing is deployed without the user asking.

**Done when** CI is green on all four jobs, every page works against the real server, and the docs match.

---

## How each phase is delivered

1. Read the frontend contract for the phase: models, API client and contract doc.
2. Write the migration, then entities and repositories, services with the rules, and controllers.
3. Write integration tests for success, validation, roles, ownership and each rule.
4. Run `./mvnw verify`, and the frontend unit tests when anything shared changes.
5. Update the docs: API.md status, the contract doc if anything changed, PROGRESS.md and README.
6. Make one commit for the phase with the project's noreply identity, then push to `main`.
