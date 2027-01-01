# Eventora: development progress

The phase plan is in [PROJECT_PLAN.md](PROJECT_PLAN.md#8-phased-implementation-checklist).

**Legend:**
- `[x]` done and tested
- `[~]` in progress
- `[ ]` not started

A feature is ticked only when it is connected to real application logic and covered by a test or a recorded manual check.

_Last updated: 2026-12-30_

---

## Phase 0: Architecture and setup

- [x] Requirements analysis, architecture, database design, API design, booking workflow, UI page list and external-service review ([PROJECT_PLAN.md](PROJECT_PLAN.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [API.md](API.md), [BOOKING_WORKFLOW.md](BOOKING_WORKFLOW.md), [UI_PAGES.md](UI_PAGES.md))
- [x] Monorepo layout: `backend/`, `frontend/`, `docs/`
- [x] Spring Boot 4.2 backend skeleton on Java 21, with feature packages (`auth`, `user`, `catalog`, `vendor`, `home`, `admin`, `common`, `config`, `demo`)
- [x] PostgreSQL 17 schema owned by Flyway:
  - V1 identity
  - V2 catalogue
  - V3 vendors
  - V4 catalogue images
  - V5 favourites (Phase 2)
  - Hibernate only validates the schema.
- [x] Configuration through `.env` or environment variables:
  - [.env.example](../.env.example) documents every setting;
  - `.env` is git-ignored;
  - the `prod` profile refuses to start without a JWT secret.
- [x] Three ways to get a database:
  - native PostgreSQL on port 5432;
  - optional Docker Compose on port 5433;
  - zero setup with `./mvnw spring-boot:test-run` (embedded PostgreSQL).
- [x] Backend integration tests on embedded PostgreSQL 17. No Docker is needed, locally or in CI.
- [x] Angular 22 frontend scaffold (standalone components, zoneless, SCSS, Vitest)
- [x] GitHub Actions CI ([ci.yml](../.github/workflows/ci.yml)): backend `verify`, plus the frontend build and unit tests. Green on GitHub since the first push.

## Phase 1: Foundation, login and homepage

### Backend (done)

- [x] Users with the roles CUSTOMER, VENDOR and ADMIN, and the statuses ACTIVE and SUSPENDED.
  - Emails are unique, ignoring case.
  - Passwords are stored as bcrypt hashes only.
- [x] Registration (`POST /api/auth/register`):
  - customers can register;
  - vendors give a business name, city and primary category, and start as PENDING, hidden from search until an admin approves them;
  - admin accounts cannot self-register.
- [x] Login (`POST /api/auth/login`):
  - a JWT (HS256). It lasted 8 hours at first; since the follow-ups it lasts 15 minutes and a refresh cookie renews it;
  - unknown email and wrong password give the same answer and take a similar time;
  - suspended accounts are refused;
  - rate limited to 5 failures per IP address and email in 15 minutes.
- [x] Role-based access:
  - `/api/admin/**` is admin only;
  - `/api/vendors/me` is vendor only;
  - JSON 401 and 403 errors with stable error codes;
  - tampered or expired tokens are rejected.
- [x] Own account:
  - `GET /api/auth/me`;
  - `GET` and `PATCH /api/users/me` (name, phone, city for customers, preferred language).
  - Suspension is re-checked in the database on these calls.
- [x] Catalogue:
  - 35 event types in 6 groups;
  - 16 vendor categories;
  - suggested services for each event type, with a **sample** budget split that sums to 100%.
- [x] Vendor search (`GET /api/vendors`):
  - text, category (primary or secondary), event type, city or service area, and paging;
  - featured vendors first;
  - only approved vendors are shown.
- [x] Homepage feed (`GET /api/home`):
  - live counts, event categories, trending events, featured vendors and budget-friendly packages;
  - a `demoDataPresent` flag.
- [x] Admin platform counts (`GET /api/admin/stats`).
- [x] DEMO DATA seeder (the `dev` profile only, never `prod`):
  - 14 demo accounts and 12 fictional vendors (one is pending), with 26 active packages;
  - every row is flagged `is_demo`;
  - descriptions say "Fictional demo vendor";
  - **no ratings or reviews are invented**.
- [x] Consistent JSON envelope and error codes, an `X-Request-Id` on every response, and Swagger UI at `/swagger-ui.html`.
- [x] Backend tests:
  - 62 tests pass (`./mvnw verify`, run on a clean copy of the commit), including the Phase 2 API tests;
  - they cover auth, roles, JWT secret and claim rules, the production-profile safety settings, the catalogue, the home feed, vendor search, profile updates, the login limiter and slugs.
- [x] Manual check against the running app:
  - `/api/home`, vendor search, demo login, a 401 on admin stats without a token, Swagger UI, `/v3/api-docs` and health.

### Frontend (done)

- [x] Design system:
  - Tailwind CSS v4 with the Eventora colours (#6546A5, #EDE5FA, #F8DDE8, #FFE5D5, #FFF9F3, #25232B);
  - self-hosted fonts (Fontsource) and Lucide icons.
  - Tailwind scans only `src/` (`source('.')`), so builds are the same wherever the project is checked out.
- [x] English and Hindi (ngx-translate; text in `public/i18n/en.json` and `hi.json`), with a language switch.
- [x] Layouts: a navbar with a mobile drawer, and a footer.
  - Only page links (Home, Vendors) show as active. Section links (Events, How it works, FAQ) used to light up on every page; this is now fixed and covered by `site-header.spec.ts`.
- [x] Homepage, all 12 sections backed by `/api/home`:
  - hero with event search, categories, trending events, featured vendors and budget packages;
  - how it works, the AI assistant intro (labelled "coming in Phase 6"), sample stories (clearly labelled as samples), FAQ and footer.
- [x] Login and register pages connected to the API, with a redirect by role (customer `/app`, vendor `/vendor`, admin `/admin`).
- [x] Route guards (signed in, and by role), an auth interceptor (never sends an expired token; a 401 signs the user out), and a dev proxy from `/api` to `:8080`.
- [x] Dashboard shells for customer, vendor and admin (live data where an endpoint exists; later features shown as "Soon"), plus the `/account` page.
- [x] Basic `/vendors` results page for the homepage search.
- [x] Scroll animations that respect `prefers-reduced-motion`. First built with GSAP; in Phase 8 the performance pass replaced it with the browser's own APIs.
  - The floating hero stickers were not animating, because Tailwind left out `--animate-float`. Fixed with `@source inline('animate-float')`.
- [x] Free-licence images (Pexels License) with [credits](../frontend/public/images/CREDITS.md).
- [x] Frontend tests and build:
  - 16 test files, 82 unit tests pass (Vitest);
  - the production build passes with a 413 kB initial bundle (budget 600 kB).
- [x] Responsive check in a real browser (Edge, headless), at 375, 768 and 1440 px wide, with motion allowed and with reduced motion:
  - no horizontal overflow;
  - every scroll-revealed section becomes visible;
  - DEMO DATA labels are shown;
  - no broken images and no console errors.

### Phase 1 exit criteria

- [x] Register, then log in, then reach the role dashboard. Checked in the browser for a new customer and a new vendor (26 of 26 checks):
  - empty or weak input is caught on the form;
  - logout works, and the guard sends a signed-out user to `/login`;
  - a wrong password is refused;
  - a duplicate email is refused;
  - the password is never kept in browser storage.
- [x] The homepage is responsive and shows live API data with DEMO DATA labels.
- [x] Auth and role tests pass (backend).
- [x] Frontend tests and build pass.
- [x] CI is green on GitHub (first run, commit `ad52637`).

---

## Phase 2: Vendor marketplace

### Backend (done)

- [x] Vendor detail API: `GET /api/vendors/{slug}`, with no contact details exposed (VendorDetailIntegrationTest).
- [x] Search filters: price range, guests (per-guest prices × guests, checked against one package), minimum rating and five sort orders (VendorSearchIntegrationTest).
- [x] Package comparison: `GET /api/packages/compare` (PackageCompareIntegrationTest).
- [x] Favourites API and the V5 `favourites` table: idempotent, customers only, capped at 200 (FavouriteIntegrationTest).

### Frontend (done)

- [x] Vendor profile `/vendors/:slug`:
  - about, service areas, cancellation policy, and services with their packages;
  - outside links are `http(s)` only and open with `rel="noopener noreferrer nofollow"`;
  - the browser tab shows the vendor's name; an unknown vendor shows "not found", and a network error offers a retry;
  - enquiry and booking, the gallery and reviews are labelled "coming soon".
- [x] Filters and sorting on `/vendors`:
  - keyword, city, service, event type, budget range, guests and minimum rating, plus five sort orders;
  - the URL holds the search, so links can be shared and the back button works; invalid values in the URL are dropped;
  - the form is checked before anything is sent (for example a reversed budget), with an error under the field;
  - active filters show as chips you can remove, with "clear all"; the empty state offers to clear the filters.
- [x] Compare up to 3 packages on `/compare?ids=…`:
  - rows that differ are highlighted, with an "only differences" switch;
  - "Lowest price" shows only when all packages use the same price unit; "Only here" marks an inclusion no other package has;
  - a link with more than 3 packages is cut to 3 with a notice, and packages that are gone say so;
  - a compare tray keeps the picks on this device (`localStorage`) and stays in step across tabs.
- [x] Favourites: a heart on vendor cards and profiles, and the page `/app/favourites` (customers only):
  - the heart changes at once and is put back, with a notice, if the API refuses (for example the 200 limit);
  - signed-out visitors are sent to sign in and brought back; vendors and admins don't see the heart.
- [x] Event type guide `/events/:code`:
  - suggested services, essentials first, each linking to matching vendors;
  - a sample budget split rounded to ₹100 and labelled as an estimate (the percentages are the seeded sample values);
  - up to 3 real vendors for the event, and a checklist preview labelled "coming soon". The home event cards link here.
- [x] Every new text is in English and Hindi, with the same keys and placeholders in both files.
- [x] Frontend tests: 159 in 27 files, all passing (`ng test`); the production build passes with a 423 kB initial bundle (budget 600 kB).
- [x] Browser checks in Edge (headless), 81 in total, all passing:
  - filters, sorting, the empty state, the back button, inline errors with no request sent;
  - the vendor profile, compare (including the 4th pick refused and a shared link surviving a reload), the event guide and not-found pages;
  - favourites as a guest, a customer (saved in the database, survives a reload, removed) and a vendor (refused);
  - 375, 768 and 1440 px wide, with and without reduced motion: no overflow, no broken images, no console errors.

## Phase 3: Core booking workflow

### Backend (done)

- [x] Customer events (`/api/events`, V6 `events` and `event_members` tables):
  - create, list, read, replace and delete, for customers only and private to their owner;
  - the date can't be in the past or more than 3 years ahead; times are both empty or both set, with the end after the start;
  - an event with open bookings keeps its date and times, and an event with any booking can't be deleted (it is kept for the records);
  - an overview with booking counts by status, the agreed and paid totals, budget left and days to go (EventIntegrationTest).
- [x] Booking requests (`POST /api/bookings`):
  - for approved vendors only, with or without a package;
  - guest limits of the package are checked, and per-guest prices give an estimate;
  - one open request per event, vendor and package (also a unique index);
  - refused on a blocked day or over a confirmed booking.
- [x] Quotations: the vendor sends or revises one (with line items that must add up to the amount, an advance and a "valid until" date); older versions are marked SUPERSEDED. The customer accepts the latest or declines it. Declining rejects the request, and the customer can then send a new one.
- [x] A booking state machine ([BOOKING_WORKFLOW.md](BOOKING_WORKFLOW.md)). Invalid moves get `409 INVALID_STATUS_TRANSITION`, and each move is written to the booking history (BookingStateMachineTest, BookingFlowIntegrationTest).
- [x] Double-booking prevention for confirmed bookings (BookingConflictIntegrationTest), in three layers:
  - the service checks for an overlap while holding a row lock on the vendor;
  - two confirmations at the same moment let exactly one through (concurrency test);
  - a PostgreSQL `btree_gist` exclusion constraint refuses overlaps even if the services are bypassed, and it is mapped to `BOOKING_CONFLICT`.
- [x] Simulated payments, with no real money and no payment gateway:
  - the customer records a payment and the vendor confirms it; a payment recorded by the vendor is confirmed straight away;
  - refunds are new records against a payment and can't exceed it; overpayment is refused;
  - the payment status is computed in Java from the confirmed records, never by AI (PaymentStatusCalculatorTest, 17 cases).
- [x] Messages between the customer and the vendor on each booking, with unread counts.
- [x] In-app notifications: list, unread count, mark one or all as read.
- [x] Public busy days (`GET /api/vendors/{slug}/availability`): confirmed slots and blocked days only, with nothing about customers (AvailabilityIntegrationTest). Vendors block days from their dashboard in Phase 5.
- [x] Every booking is private to its customer and vendor; anyone else gets 404, and admins get 403 (they read every booking in the admin tools, Phase 7).
- [x] DEMO DATA: the demo customer has a sample event three weeks ahead, with one booking in each of three stages (REQUESTED, QUOTATION_SENT, and CONFIRMED with a sample advance). It is created through the real services, so the history, notifications and totals are real.
- [x] Backend tests: 106 in total, all passing (`./mvnw verify`).

### Frontend

- [x] Event pages `/app/events`, `/app/events/new`, `/app/events/:id` and its edit page:
  - a list with an empty state that says what to do, and a form with field errors linked to the fields;
  - an overview with the counts, agreed and paid totals, budget left and days to go, all from the server;
  - 42 unit tests (event form, overview, list).
- [x] Booking request `/vendors/:slug/book`:
  - pick the event and an optional package, use the event's times or different ones, and see a price estimate;
  - the vendor's busy-days calendar shows confirmed bookings and blocked days, and a request over a confirmed booking is refused with a clear message before anything is sent;
  - 19 unit tests, and 10 for the calendar.
- [x] Booking detail `/app/bookings/:id` and `/vendor/bookings/:id`, for both parties:
  - the timeline from the booking history, and the "next step" for each status;
  - quotations: the vendor sends or revises one, with line items whose sum becomes the total, and the customer accepts or declines it;
  - simulated payments: the customer records one and the vendor confirms it, with no real money and no gateway;
  - messages;
  - only the actions the state machine allows are offered, and each asks for confirmation;
  - 32 unit tests (detail, quotations, payment form).
- [x] Booking lists: the customer's bookings `/app/bookings`, and the vendor's inbox of requests `/vendor/bookings` (13 unit tests).
- [x] A notification bell in the header, with the unread count, a list, and "mark as read" (17 unit tests).
- [x] A live browser check against the running backend (2026-12-21, Edge headless):
  - a new customer creates an event and requests a booking;
  - the vendor sees it in the inbox and sends a quotation;
  - the customer accepts it and the vendor confirms the booking;
  - the customer records a payment, the vendor confirms it, and both exchange messages;
  - the bell shows the unread notifications;
  - accepting an already confirmed booking returns `409 INVALID_STATUS_TRANSITION`;
  - a second request for a day the vendor already has confirmed is refused on the request page;
  - nothing overflows at 375 px, and there are no console errors or 5xx responses.

## Phase 4: Planning tools

### Backend (on GitHub since backend phase B1, 2026-12-28)

The frontend was built first, on the user's instruction; the backend waited until it had been checked against the pages, field by field. The endpoints are in [API.md](API.md#planning-tools-budget-checklist-guests-and-rsvp).

- [x] Access for every planning endpoint (`EventAccess`): customers only; any accepted member reads, OWNER or EDITOR changes (403 `EVENT_READ_ONLY`), a cancelled or completed event is read-only (409 `EVENT_CLOSED`), and a non-member gets 404. Each answer carries `canEdit`.
- [x] Budget: a total and up to 30 categories, each optionally tracking a service type; bookings count in the category of their service. Committed, paid, pending and remaining amounts, the cost per guest and the alerts are worked out on the server, in rupees with two decimals. A sample split by the event type's usual shares, labelled as a sample. A CSV export that a spreadsheet can't run as formulas.
- [x] Expenses paid outside Eventora: up to 500 per event, with the paid part never more than the amount.
- [x] Checklist: up to 300 tasks, open ones first by due date and priority, overdue by India time. Suggested tasks for the event type in the user's language, with due dates counted back from the event; running it again skips titles already there.
- [x] Calendar files (`.ics`): the event, its confirmed bookings and the open tasks for a member, in their language; for a guest, the event as the invitation describes it, with nothing else.
- [x] Guests: up to 1,000, party size 1 to 50, phone numbers stored ready for a free WhatsApp link, and a bulk import of up to 200 that saves all lines or none. The host can record a reply and mark the invitation as sent.
- [x] The invitation text, with four templates and an optional RSVP deadline no later than the event.
- [x] The guest's RSVP page without an account: a private link of 32 random bytes, which a new link replaces at once. Replies close when the event is cancelled, over, or past the deadline. The host gets one unread notification for new replies. Each client address gets 120 views and 30 replies per 10 minutes, then 429 with `Retry-After`.
- [x] `GET /api/bookings?eventId=` for the event overview.
- [x] Migration `V7__planning_tools.sql`: `budget_categories`, `expenses`, `tasks`, `guests`, `invitations`. It runs after V8 to V11 on a database that already has those (`out-of-order`).
- [x] Tests: 246 backend tests (91 new: budget, expenses, tasks, calendar files, guests, RSVP and its limits, `FixedWindowLimiter`, the bookings filter). A new browser test goes through the budget and its CSV, the checklist, adding a guest and the guest's reply on the RSVP page; another checks the budget and guest pages on a phone. The "Next server update" browser test no longer includes the planning pages.

### Frontend (built, unit-tested and checked live against the local backend)

Each event has four planning tabs, linked from the event overview: Budget, Checklist, Guests and Invitation (`/app/events/:id/…`, customers only). Members with the VIEWER role, and cancelled or completed events, get a read-only view.

- [x] Budget `/app/events/:id/budget`:
  - set a total and share it out between categories, optionally linked to a service type; a suggested split from the event type's **sample** percentages can be applied, and it is labelled as a sample, not a quote;
  - committed, paid, pending and remaining amounts per category and in total, the cost per guest, and alerts when spending reaches 90% of a limit or goes over it. **Every figure comes from the server (Java)**; the page only shows them, and AI is never used for money;
  - bookings for the event with their status and agreed or estimated amounts, and other expenses (add, edit, delete, with due dates and paid amounts);
  - bars drawn with CSS (no chart library), which respect reduced motion; CSV export.
  - Demo bookings carry the DEMO DATA badge, and a note says demo prices are not real quotes.
- [x] Checklist `/app/events/:id/checklist`:
  - tasks with a due date, priority, note and linked service; mark done, edit, delete;
  - the usual tasks for the event type added in one go, with due dates counted back from the event day;
  - filters: all, open, overdue, due this week, done; a progress bar;
  - open tasks with due dates and confirmed bookings saved to any calendar app as an `.ics` file.
- [x] Guests `/app/events/:id/guests`:
  - add guests one by one or paste many lines at once; groups and party sizes; search and filter by reply;
  - a summary of parties, people coming and their food preferences;
  - each guest has a private RSVP link, shared through a free `wa.me` link or copied. Opening WhatsApp marks the guest as invited. A link can be replaced if it was sent to the wrong person;
  - replies taken by phone can be recorded by the host.
- [x] Invitation `/app/events/:id/invitation`: four templates (classic, floral, festive, minimal), the wording, an RSVP deadline and an optional food-preference question. The preview is the same card guests see.
- [x] Guest RSVP page `/rsvp/:token` (public, no account):
  - the guest sees the invitation and replies attending or not, with the number coming, food preference and a note;
  - after replying, the page shows the reply the server saved, not an assumed success;
  - closed replies (event cancelled, completed or past, or the deadline passed) are explained;
  - a malformed link is refused before any request, and the page is not indexed by search engines.
- [x] Every new text is in English and Hindi with the same keys.
- [x] Counts read correctly for one: "in 1 party", "1 guest ready to add", "Add 1 guest", "Added 1 guest." and "in 1 day", not "1 parties" or "1 days" (fixed 2026-12-22). Texts with a number have a `…One` key next to them, picked by the `evCountKey` pipe; Hindi uses the singular verb where it changes ("1 मेहमान जोड़ा गया"). Checked live, 19 of 19.
- [x] Unit tests for the page logic: filters, "due this week", read-only rules, budget bar colours, the sample split, alerts, phone numbers and `wa.me` links, pasted guest lists, CSV file names and the RSVP invitation view.
- [x] Live browser check of all five pages (2026-12-21) against the backend running locally, with the parked Phase 4 code:
  - budget: the sample split, saving the plan, the confirmed booking and an expense adding up to the committed total, the alert for a category over its share, and the CSV;
  - checklist: suggested tasks, adding a task, the Done filter and the `.ics` file;
  - invitation saved;
  - guests: a guest added; the `wa.me` link carries the number and the private RSVP link; opening it marks the guest invited on the server, and the "Not invited yet" filter then leaves them out;
  - RSVP: a malformed link is refused with no request, the page is marked `noindex`, the guest replies, and the host sees the reply;
  - nothing overflows at 375 px.
  - The whole check, Phases 3 and 4 together, passed 55 of 55.
- [x] The customer sidebar no longer lists Budget and Guests as "Soon". They are tabs of each event, reached from "My events".

## Phase 5: Vendor dashboard

### Frontend (built and unit-tested; works against the server since B2)

The vendor sidebar now links every tool, and nothing is "Soon" any more. The contract the pages are built against is in [PHASE5_API.md](PHASE5_API.md). On a server older than B2, where an endpoint is missing, the page says "Built and waiting for its server part", shows what is real today, and never pretends to save.

- [x] **Messages inbox**, `/vendor/messages` and `/app/messages` (customers too). **Works today** with the live booking and message endpoints:
  - conversations sorted unread first, then newest, with a search by name, event or booking ref;
  - the open conversation is kept in `?booking=`, so a reload opens it again;
  - two panes on large screens, one pane with a back link on phones;
  - closed bookings are read-only.
- [x] **Calendar**, `/vendor/calendar`. A month grid (Monday first, India dates) that works with the keyboard and shows booked, blocked and past days with icons and text, not colour alone, plus the month's upcoming confirmed bookings.
  - Works today: it shows the public busy days and the confirmed bookings.
  - Since B2: blocking and unblocking days with a private note.
- [x] **Business profile**, `/vendor/profile`. Sections for basics, categories (up to 6), cities served (up to 20), private contact details, links, experience and cancellation policy, with validation in the browser (Indian mobile number, https links, Instagram handle). It also has a verification banner, a "changed elsewhere, load the latest" alert, discard and an unsaved-changes warning.
  - Since B2: editing, saved on the server, with the stale-save check.
- [x] **Photos**, `/vendor/photos`. Drag-and-drop or choose files, with checks before upload (JPEG, PNG or WebP, up to 5 MB, 24 photos). Files upload one at a time from a queue with progress, cancel and retry. Each photo has a caption, can be made the cover, and can be deleted after a confirm. There are also photo tips.
  - Since B2: uploads, captions, cover and delete, with the photo kept in the database without its EXIF or GPS data. On an older server the drop zone is hidden, so nothing pretends to upload.
- [x] **Services and packages**, `/vendor/services`. Service cards with their packages; add, edit, pause and delete; price unit, guests range, duration, inclusions and extra charges. Deleting something still in use offers "Pause instead". The limits are 20 services and 12 packages each.
  - Since B2: adding, editing, pausing and deleting, with the starting price worked out on the server.
- [x] **Earnings**, `/vendor/earnings`. KPI tiles, a 12-month chart of booked value against received (hatched bars, a legend, arrow keys, a table view), the booking pipeline, and a year switcher. A note says Eventora takes no money and customers pay vendors directly. Every figure comes from the server.
  - Since B2: the stats themselves, worked out in Java from the bookings and payment records.
- [x] **Verified reviews**, built for three places:
  - `/vendor/reviews` shows the summary and 5-to-1 bars, with a reply or edit-reply on each review;
  - the customer's booking page gets a review form, but only when the server offers `REVIEW` on a completed booking;
  - the public vendor page gets a reviews section when the vendor has reviews.

  All three work since B2. No rating or review is ever invented: the demo data has none, and every review comes from a completed booking.
- [x] Tests: 739 frontend unit tests pass in total, of which about 255 are new for Phase 5. The production build is clean, the first load is 513 kB (budget 600 kB), and English and Hindi have the same keys.
- [x] **Backend:** the profile, media, services, calendar, stats and review endpoints in PHASE5_API.md, built in B2. See [Backend phases](#backend-phases-b0-to-b7).

## Phase 6: AI assistant (optional Gemini)

- [x] Frontend: `/app/assistant`, linked from the customer sidebar and the dashboard's planning tools. It has:
  - an event picker;
  - six quick actions with an optional note;
  - free chat in English or Hindi;
  - structured answers: a plan, a budget split, vendor cards, themes, a checklist that can be added to the event once, and a budget explanation;
  - past chats with delete;
  - a privacy note.

  It shows which tools still work without AI, and it turns chat off when the model isn't available. Built-in answers are labelled "Built-in suggestion (AI is off)". Covered by unit tests for the helpers, the result views and the page.
- [x] **Backend (B6, 2026-12-30).** `/api/ai/*` is on the server: see [Backend phases](#backend-phases-b0-to-b7) and [API.md](API.md#apiai).
- [x] Backend-only Gemini calls, structured JSON, quick actions, vendor suggestions grounded in the database
- [x] Usage limits and a fallback when there is no key or the quota is used up. Answers aren't cached: each one depends on the event and the chat so far, and only answers count towards the daily limit

## Phase 7: Admin dashboard

### Backend (on GitHub since backend phase B3, 2026-12-30)

The endpoints are in [API.md](API.md#apiadmin) under `/api/admin` and `/api/complaints`, matching what the pages below already expected.

- [x] **Users.** Every account with search and role and status filters. Suspending needs a reason and ends the account's sign-ins at once (since the B3 security follow-up, a page already open is refused from its next request); an admin can't change their own account.
- [x] **Vendor verification.** The queue and the full vendor detail. Approve, reject (with a reason), suspend (with a reason) and reinstate, only in the allowed order. Only approved vendors are in the marketplace. The vendor gets a notification in their language.
- [x] **Categories.** Add and edit event types and service categories. The code is fixed once created. A category in use can be switched off but not deleted.
- [x] **Bookings and payments**, read only, with the payment totals. Admins still can't open bookings through `/api/bookings`.
- [x] **Complaints** from customers and vendors, optionally about one of their own bookings. At most `complaints.maxOpen` open per account. Admins take, resolve (with a note), close or reopen them; the person who raised it is notified when it is resolved or closed.
- [x] **Review moderation.** A customer or vendor can report a review to the admins once, with a reason, but not their own (`POST /api/reviews/{id}/flag`). A reported review is `FLAGGED` and stays shown. Admins see reported reviews first, with the number of reports and the latest reason, and publish the review again or hide it with a note. Either answer resolves the reports, and the vendor's rating and review count are worked out again at once.
- [x] **Reports**: sign-ups, bookings, amounts recorded, categories and cities, over 1 to 24 months in India time. Sample data can be left out, and each report says how many sample rows it counted.
- [x] **Settings**: sign-ups open for customers and for vendors (a closed one answers 403 `REGISTRATION_CLOSED`), the open-complaint limit, and `ai.dailyLimit` (20 to start), the AI assistant's model answers per customer per day, which applies at once. Descriptions in English and Hindi.
- [x] **Activity log**: every admin change, written in the same transaction, with the admin, the target, the reason or the changes, and the address.
- [x] Migration `V13__admin_tools.sql`: `complaints`, `review_reports`, `platform_settings` (with the four settings) and `admin_activity_logs`. Only new tables.
- [x] Tests: 25 new backend tests (403 in total pass, with B6's), each a whole admin, moderation or complaint flow, plus access for every admin endpoint and the AI assistant's limit following its setting. Tests that approve a vendor take it out of the marketplace again afterwards, because other tests count the approved demo vendors. A new browser test file goes through approving and suspending a vendor, suspending and reactivating an account, a complaint from the customer's form to the admin's answer, a setting, and every admin page on this server, reviews included. With B6 also on the server, no page waits for its server part any more, so the "Next server update" browser test file (`pending-features.spec.ts`) was removed.

### Frontend (built and unit-tested)

The admin sidebar now links every admin tool, and the overview has a shortcut to each one plus a "Review now" link when vendors are waiting. The contract is in `docs/API.md` under `/api/admin` and `/api/complaints`. On a server without an endpoint, its page says "This admin tool isn't available on this server yet" and changes nothing. Each page shows only the actions the server allows for each row. After a conflict, it offers a refresh. Rows from demo data are labelled.

- [x] **Users**, `/admin/users`. Every account, with search and role and status filters. Suspend or reactivate with a reason. An admin's own account is marked and has no suspend button.
- [x] **Vendor verification**, `/admin/vendors` and `/admin/vendors/:id`. The queue, filtered by status, with search. The detail page shows the full profile, bookings by status and the vendor's audit history. Approve, reject, suspend and reinstate, with a reason where one is needed.
- [x] **Categories**, `/admin/categories`. Event and vendor categories: add, edit, and delete when unused.
- [x] **Bookings and payments**, `/admin/bookings` and `/admin/payments`. Read only. Bookings can be filtered by status and searched; payments are filtered by status and method. Payments show totals for confirmed, refunded and awaiting confirmation. A note says payments are records and no money moves.
- [x] **Reviews**, `/admin/reviews`. Reported reviews first, with the report count and the latest reason. Hide (with a note) or publish.
- [x] **Complaints**, `/admin/complaints`. Take, resolve (with a note), close or reopen.
- [x] **Reports**, `/admin/reports`. Sign-ups, bookings, amounts recorded, categories and cities over 3, 6 or 12 months, drawn as CSS and SVG charts with no chart library. Sample data is left out unless the admin includes it, and the page says how many sample rows were counted.
- [x] **Settings**, `/admin/settings`. On/off, number and text settings, whichever the server returns. Only changed values are sent, and refused values are marked next to their field.
- [x] **Activity log**, `/admin/activity`. Every admin change, newest first, filtered by action and target, with links to vendors.
- [x] **Help & complaints** for customers and vendors, `/app/complaints` and `/vendor/complaints`, linked from both sidebars. A form, with an optional booking, and the list of the user's complaints with their status and the admin's reply. "Report a problem" on each booking page opens the form with that booking chosen.
- [x] Tests: 897 frontend unit tests pass in total, of which 141 are new for Phase 7. The production build is clean, the first load is 530 kB (budget 600 kB), and English and Hindi have the same keys.
- [x] Follow-up (23 Dec): a count of one now reads "1 vendor", "1 booking made", "Offered by 1 vendor" and so on, in English and in Hindi (शिकायत, की, मिली), on the eight admin pages that show counts. On a phone the admin search box takes the whole row, and bookings and complaints show a shorter hint inside it with the full text kept as its label, so no hint is cut off at 412 or 1280 px in either language. 10 new unit tests.

## Phase 8: Advanced polish

- [x] Design refresh, brought forward while building the Phase 3 and 4 frontend:
  - light, dark and automatic modes with four colour themes (Grape, Sunset, Ocean, Matcha), chosen in the header and remembered on the device;
  - the colour tokens are generated by `frontend/scripts/gen-themes.mjs`, which fails if a text and background pair misses the WCAG contrast level;
  - a new heading font (Bricolage Grotesque, self-hosted through Fontsource, free);
  - short muted background videos on the homepage hero and three event cards. They are free Pexels clips, credited in `public/images/CREDITS.md`. They play only while on screen, have a pause control, and stay still with reduced motion or data saver;
  - a refreshed 404 page;
  - unit tests for the theme service, the theme picker and the video player.
- [x] **Installable app (PWA)**, using Angular's own service worker (free, no extra service):
  - a web app manifest with name, colours and icons (192 px, 512 px, a maskable 512 px and an Apple touch icon), so browsers offer "Install app" and phones can add Eventora to the home screen;
  - production builds keep the app's own files (code, styles, both languages, icons and images) on the device, so the app opens and moves between pages without a connection. It never keeps API answers: bookings, guests and payments always come from the server, and offline the pages show their normal "couldn't load" state instead of old data. `ngsw-config.json` has no data groups, and a unit test guards that;
  - a notice says when the device is offline and what can't work, and a short message says when the connection is back;
  - after a new deploy, the app offers "A new version of Eventora is ready" with Reload and Later. It checks again when the tab comes back, at most every 15 minutes. If the copy on the device is broken, it asks for a reload;
  - development (`ng serve`) and tests run without a service worker;
  - tests: 17 unit tests, plus a live check against a production build and the local backend. That check covers installability, the stored files, signing in, offline pages, Hindi offline, 375 px width, coming back online, and both update choices, and confirms that no API answer was stored.
- [x] New sign-in and registration visual (it was a single wedding photo):
  - a tilted, slowly moving wall of twelve kinds of celebration (birthday, college fest, haldi, office party, concert, Diwali, graduation, sangeet, freshers, a wedding mandap, garba, house party), two floating muted reels, and a headline whose event word changes ("Garba night sorted.");
  - small screens get a slim moving photo strip above the form instead;
  - the photos are 480×360 copies (about 277 kB for all twelve, against about 700 kB for the originals). The wall is only rendered on large screens and the strip only on small ones, so each loads only its own images;
  - a pause button stops all of it (WCAG 2.2.2), and nothing moves with reduced motion or data saver;
  - English and Hindi; unit tests in `auth-shell.spec.ts`.
- [x] **Hindi review** (2026-12-22). Every page was opened in Hindi as a visitor, customer, vendor and admin (52 pages), listing each line with English letters and no Hindi. What is still English is people's own text, demo data, names (Eventora, UPI, email addresses, booking references) and "English" in the language switch. Fixed:
  - budget category names, their service-type badges and the budget alerts. A category still named after its service type (as the sample split names them) now follows the language; a name the user typed stays as typed. The plan form saves an unchanged default name under the service type's own name, so it keeps following the language;
  - service-type names in the checklist, the task and expense forms and the admin vendor pages, and the service-type descriptions in the event guide (Hindi texts for all 16);
  - the event type on the invitation card;
  - the booking history notes "Quotation v1 sent", "… accepted" and "… declined", which the server writes in English. The page translates only those exact notes, and only on the status change they belong to; anything typed is shown as written;
  - the review card's event type, once the reviews endpoint sends the new optional `eventType` code (added to `PHASE5_API.md`);
  - a unit test now checks both translation files: the same keys and placeholders, no empty text, and a Hindi description for every listed category.
- [x] **Planning together** (collaboration and voting). The frontend is built and unit-tested, and works against the server since B4 (see [Backend phases](#backend-phases-b0-to-b7)). The contract is in `docs/API.md` under "Planning together".
  - A **Team** tab on every event (`/app/events/:id/team`), also listed on the event overview.
  - **People.** The organiser invites someone by email as "Can edit" or "View only". The page warns before sending if the address is already on the team, and shows how many places are used. Each invitation gets a private link to copy or share through a free `wa.me` link or by email. The organiser can change a role, make a new link, invite again after a decline, cancel an invitation or remove someone. Other members see their own role and can leave.
  - **Invitation page** (`/join/:token`). It shows the event, who invited them, the role and which account to use (the address is masked). Signed out, it offers sign-in or registration and comes back to the link afterwards. Customers join or decline; declining needs no account. A different account or a vendor account is told why and can switch. Expired, used or cancelled links say so. The page is kept out of search engines and sends no referrer.
  - **Shared shortlist.** Editors add a vendor, or one of its packages, from saved vendors or by search, with a short note. Everyone likes or dislikes each option. Options are ranked, the best are marked "Top pick", "Compare top picks" opens the comparison page, and "Request booking" opens the booking form with the package and event chosen. Options no longer offered are marked and can't be voted on.
  - **Who paid.** Each paid expense from the budget can record which member paid it. The page splits the total evenly between the members ticked (in paise, so shares add up exactly) and says who pays whom. Payments without a payer are left out and the amount is shown. Eventora doesn't move money.
  - The sign-in and registration pages keep a safe return address on the links between them.
  - Tests: 990 frontend unit tests pass in total, of which 60 are new for planning together. The production build is clean, the first load is 535 kB (budget 600 kB), and English and Hindi have the same keys (183 new each, added only).
- [x] **Backend for planning together**: built in B4, see [Backend phases](#backend-phases-b0-to-b7).
- [x] **Performance pass** (2026-12-22). Measured on production builds in a headless browser with a slow mobile profile, before and after:
  - home page: main-thread blocking time 4.1 s down to 2.5 s, largest paint 7.7 s down to 6.3 s, layout shift 0.11 down to 0.001;
  - `/vendors` blocking time 2.0 s down to 1.6 s; the event guide (`/events/wedding`) layout shift 0.18 down to 0; the customer dashboard blocking time 0.69 s down to 0.40 s;
  - not improved: the budget page still shifts by 0.08 as its numbers arrive.
  - What changed:
    - GSAP is removed. The `reveal` and `countUp` directives use the browser's IntersectionObserver and Web Animations API and never read layout. What is on screen when the page first draws is never hidden or re-animated, and nothing moves with reduced motion;
    - the home page's card lists (event types, services, featured vendors and packages) are built only as they near the screen (`@defer`), and long sections below the first screen are skipped by the browser until needed (`render-lazy` in `styles.css`: `content-visibility` with a reserved height);
    - layout shifts: the hero keeps room for its category chips while the feed loads, the main area is at least a screen tall so the footer isn't shown and then pushed away, and the language file starts downloading with the page;
    - background videos also stay still on 3G or slower connections, where they would crowd out the page.
  - The home page's own code is 48 kB instead of 120 kB. The first load is 551 kB (budget 600 kB): 15 kB more, because Angular's `@defer` code sits in the shared framework code every page loads (about 4 kB more over the network).
- [x] **Section links land on their section.** "FAQ", "Packages", "How it works" and the other section links now stop just below the sticky header, on a fresh load and on a click, at 1350, 1024, 412 and 360 px wide. Before, they could land hundreds or thousands of pixels off, because the page kept growing after the jump. Now the section is held in place while the page fills in, and let go as soon as the reader scrolls, taps or types (`core/scroll/section-links.ts`). Going back still returns to where the reader was.
- [x] Tests: 1,005 frontend unit tests pass in total, of which 15 are new for the performance pass and section links. The production build is clean.
- [x] **Maps (Leaflet and OpenStreetMap), frontend** (2026-12-23). Free, no API key:
  - a vendor's page has a "Where they work" section, reached by a "See on map" link. It lists the base city and service areas, and shows the same cities on a map as approximate 12 km areas, labelled as approximate. Cities the map doesn't know are listed as "Not on the map";
  - search results have a List and Map switch (`?view=map`). The map groups the vendors on the current page by base city, with a count pin per city. Choosing a pin or a city button applies the city filter, and choosing it again clears it;
  - privacy: nothing from OpenStreetMap loads until the visitor presses "Show map", which tells them their internet address goes to OpenStreetMap. The choice is remembered on the device and can be undone with "Turn off maps";
  - Leaflet and its stylesheet load only when a map is shown (about 38 kB compressed). The first load is 552 kB (budget 600 kB);
  - the OpenStreetMap credit is always shown, scroll-wheel zoom is off, and the tile address is one setting (`MAP_TILES`), so a production install can use its own tile server as the tile usage policy asks;
  - offline, failed loads and failed map pictures each show a clear message with a way to try again. Pins work with the keyboard. Motion is reduced when the device asks for it, and the map is darkened in dark mode;
  - when pins crowd together (a map of all India), a city name that would cover another pin or name is hidden. The chosen city keeps its name first, then the bigger groups; a hidden name still shows on hover and in the list of cities. The pins of very close cities (Mumbai and Pune) can still overlap at that zoom; zooming in separates them;
  - vendor names are written into pins as text, never as markup;
  - English and Hindi; unit tests with a fake Leaflet (`src/testing/fake-leaflet.ts`), and a browser check on a production build: consent, tiles, choosing a city, the vendor page, blocked tiles, offline, dark mode, Hindi, and no sideways scrolling at 1280 and 412 px;
  - started in another session, then reviewed, finished and tested here.
  - **Vendor pins from the server since B5:** a vendor's own location (`location` on `GET /api/vendors/{slug}`) and `GET /api/vendors/map`, see [Backend phases](#backend-phases-b0-to-b7) and [MAPS.md](MAPS.md). Without a location, maps use built-in public city centres.
- [x] The vendor page's "See packages" and "See on map" links and the event guide's budget link now stop just below the header like the other section links. Before, they stopped 192 px down, because their sections added a second gap on top of the one the page keeps for in-page links.
- [x] The "Some map pictures didn't load" notice now sits just below the map instead of over it, where it covered the zoom buttons and the top pins.
- [x] Tests: 1,042 frontend unit tests pass in total, of which 37 are new for maps. The production build is clean.

## Phase 9: Testing and deployment preparation

The frontend side of Phase 9 was done on 2026-12-23, while the backend is paused on the user's instruction. The rest of Phase 9 (every workflow checked on the full backend) follows once the server parts of Phases 4 to 8 are on GitHub.

- [x] **Browser tests (Playwright)** in `e2e/`, against the production build and the committed backend, at desktop (1280 px) and phone (Pixel 7) sizes. See [TESTING.md](TESTING.md).
  - [x] These pass on desktop in Edge:
    - the home page;
    - signing in, and each role kept to its own area;
    - the marketplace;
    - the whole booking workflow between a customer and a vendor, including one booking per slot and another customer's booking being refused.
  - [x] First full run, in CI on 2026-12-23, with both projects against the committed backend: 46 of the 50 tests passed. The 4 failures are fixed:
    - past days in the availability calendar (vendor profile and booking request) had a contrast of 2.7:1. They now use the normal muted text (6.6:1), and still look different from open days, which have a box;
    - the package "Book this" buttons were announced as "Request a booking for …", which doesn't contain the words on the button, so someone using voice control couldn't say what they see (WCAG 2.5.3). They are now announced as "Book this: " and the package name;
    - a pending-pages test looked for the event's title in the page heading. The title is in the header above it;
    - on the home page, axe compared the moving tape of event names with the page instead of the tape, because most of the tape is off-screen. The tape is decorative and hidden from screen readers, so the check leaves it out. Its colours are checked by the theme generator.
  - [x] All 50 pass in CI after the fixes, at both sizes (run 51290206362).
- [x] **CI** runs the browser tests after the backend and frontend jobs, and uploads the report and traces when a test fails. A failing browser test fails the run, like the other jobs (see [TESTING.md](TESTING.md#continuous-integration)).
- [x] **Planning pages on a server without Phase 4.** Budget, checklist, guests, invitation and the guest's RSVP page show the "Next server update" panel instead of "Event not found" or "Invitation not found". They still say "not found" when the server says the event or invitation doesn't exist. 10 new unit tests.
- [x] **Security review**, recorded in [SECURITY.md](SECURITY.md):
  - covered: the frontend code, the server's security settings, the npm packages and the git history;
  - results: `npm audit` finds no vulnerabilities, there are no secrets in the history and no unsafe HTML;
  - open items are listed there and below.
- [x] **Accessibility check with axe** (WCAG 2.1 A and AA) on the production build: 6 pages, in light and dark mode.
  - It found one serious problem, now fixed: in the default theme in dark mode, the dark text on the orange stickers on the home page had a contrast of 4.49:1, just under the 4.5:1 that small text needs. That orange is now slightly lighter (4.6:1), and the theme generator (`frontend/scripts/gen-themes.mjs`) checks this pair in every theme, so it can't come back unnoticed.
  - After the fix, axe finds no serious or critical problems on any of the 6 pages.
  - `accessibility.spec.ts` runs the same check in the browser tests, on 8 pages with real data, including a vendor profile and the customer dashboard. Its first run found two more serious problems on the vendor profile, fixed as listed under the browser tests above.
- [x] **A Content Security Policy for deployments.** It was checked in Edge against the production build, with no violations on 7 pages in light and dark mode, in English and Hindi. `frontend/scripts/csp-hashes.mjs` prints the inline-script hashes for each build.
- [x] **Documentation:**
  - the README (status, what works today, tests, layout);
  - [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md) and [DEPLOYMENT.md](DEPLOYMENT.md). Free hosting is documented as optional, and nothing is deployed;
  - the known limitations below.
- [x] Tests: 1,052 frontend unit tests pass in total, of which 10 are new. The production build is clean, with a first load of 552 kB (budget 600 kB).
- [x] **An icon name the app doesn't know no longer breaks a page.** Category icons come from the server unchecked, and Lucide stops drawing the page on a name it doesn't know: with a category icon of `utensils`, the vendors page showed blank cards. The app now draws a sparkles icon in its place, with a console warning during development (`provideAppIcons` in `frontend/src/app/core/icons.ts`). Unit tests still fail on a mistyped icon name in a template. 5 new unit tests, 1,057 in total.
- [ ] Every workflow checked on the full backend, and browser tests for Phases 4 to 8, once their server parts land.

---

## Follow-ups after Phase 9

Five optional follow-ups, done one at a time. Only these touch the backend; the parked Phase 4 backend stayed parked until backend phase B1.

- [x] **Stay signed in.**
  - The login page has a "Keep me signed in" box. Ticked, the sign-in lasts until the app has gone unused for 30 days. Not ticked, it ends when the browser closes.
  - Backend: the access token lasts 15 minutes. A refresh token in an `HttpOnly` cookie renews it (`POST /api/auth/refresh`), and `POST /api/auth/logout` ends the sign-in on the server. The database keeps only a hash of each refresh token (migration `V8__refresh_tokens.sql`). Each token works once, and a copy used again later ends that sign-in.
  - Frontend: an expired access token is renewed when a page or a request needs it, one renewal at a time across tabs. If the server can't be reached, the user stays signed in and the next request tries again. Signing out also tells the server.
  - A suspended account is signed out everywhere at its next renewal. A role change applies within 15 minutes. (Since the B3 security follow-up, both apply from the next request.)
  - Flyway now accepts a lower migration number after a higher one (`out-of-order`), because V8 is on GitHub before the parked V7.
  - Tests: 117 backend tests (11 new), 1,085 frontend unit tests, and 2 new browser tests (renewing after the access token runs out; closing the browser without "keep me signed in").
- [x] **Server text in the reader's language.**
  - Notifications are saved as a message code with its values, next to the English text. The server writes the title and body when they are read, in the language the app asks for (`Accept-Language`: Hindi for `hi`, English otherwise). The app sends the page's language with every API call, so switching the language switches the notifications too. Texts: `backend/src/main/resources/i18n/notifications.properties` and `notifications_hi.properties`, with the same keys and placeholders (a test checks).
  - Amounts the server writes are grouped the Indian way, as on the pages: ₹1,50,000. Before, ₹1 lakh or more came out as ₹150,000.
  - Booking history notes about quotations are codes with the quotation's version (`noteCode`, `quotationVersion`), and the timeline writes them in the page's language; `note` keeps only the customer's own reason. Migration `V9__server_text_codes.sql` gives the existing English notes their codes, and the timeline still reads the old sentences from an older server.
  - The guest's RSVP page names a listed event type in the guest's language when the RSVP answer carries its code (`eventTypeCode`). That answer comes from the Phase 4 backend, on GitHub since backend phase B1.
  - On a Hindi page, the server's English field messages become "यह वैल्यू जाँचें।", and the English explanation under some booking errors is left out. The forms check the same rules before sending and show their limits in Hindi.
  - Tests: 129 backend tests (12 new), 1,093 frontend unit tests (8 new), and the 52 browser tests pass.
- [x] **Notification emails** (optional, off by default). See [EMAIL.md](EMAIL.md).
  - What appears in someone's notifications can also be emailed to them, in the language chosen on their account page, with a link back to the app and a line saying how to stop the emails. The account page has an **Email me my notifications** switch (on for new accounts). It says when the server sends no emails yet, and demo accounts get none.
  - `EVENTORA_MAIL`: `off` (the default), `log` (written to the backend log; the default in `dev`) or `smtp` (any SMTP server, such as a Gmail account with an app password). `docker compose --profile mail up -d mail` starts Mailpit, a free local mail catcher, to see the emails in a browser.
  - An outbox in the database: a notification is marked to be emailed in the same transaction that writes it, and a background job sends what is waiting every 30 seconds (20 a run). A mail server that is down never affects a booking. Emails are tried 3 times (5 and then 10 minutes apart), sent at most once, and not sent to demo or suspended accounts, to people who turned them off, once the notification has been read in the app, or after 2 days. Migration `V10__email_notifications.sql`.
  - Wrong settings stop the backend at startup with the variable's name. The SMTP password is never logged.
  - Tests: 142 backend tests (13 new, including sending through a stand-in SMTP server), 1,097 frontend unit tests (4 new).
- [x] **UPI pay links** (free, no payment gateway). See [BOOKING_WORKFLOW.md](BOOKING_WORKFLOW.md#paying-by-upi).
  - A vendor adds the UPI ID they take payments at on the account page (`name@handle`, saved in lower case; empty turns it off). Demo vendors can't, because anyone can sign in to them. Migration `V11__vendor_upi.sql`, with `CHECK`s for the format and for demo profiles.
  - While a payment can be recorded, the booking's customer sees **Pay by UPI**: the amount (what is most likely due next, never more than is still open), a button that opens their UPI app (`upi://pay`) and a QR code to scan on a computer, with the vendor's UPI ID, business name, the amount and the booking reference filled in. The QR code is drawn in the browser by `qrcode-generator` (MIT licence, no dependencies, about 21 kB, loaded only for this panel).
  - **I've paid, record it** opens the record form with the amount and UPI filled in and asks for the UPI transaction ID. The payment then waits for the vendor to confirm it, as before. The panel says Eventora can't see UPI payments, and asks the customer to check that their UPI app shows the vendor's name before paying.
  - Only the booking's customer gets the UPI ID, only while a payment can be recorded, and only for an approved vendor who isn't suspended or a demo. The public profile never shows it. On a demo vendor's booking the customer sees a DEMO DATA note instead; the vendor sees a link to the account page.
  - Tests: 145 backend tests (3 new), 1,115 frontend unit tests (18 new), and the 52 browser tests pass.
- [x] **Deployment settings for free hosting** (prepared and tested locally; not deployed). See [DEPLOYMENT.md](DEPLOYMENT.md).
  - A `Dockerfile` builds the whole app into one container. With `EVENTORA_WEB_DIR` set, the backend also serves the built Angular app (`FrontendConfig`): app pages get `index.html`, files with a hash in their name are cached for a year and the rest is checked on each visit, and the pages get the Content Security Policy and the other security headers. The policy's inline-script hashes are worked out from `index.html` when the server starts. `/api` and the other server paths keep their own rules.
  - Made for a small machine: a small Java heap, 20 request threads, 5 database connections, and a class data sharing archive made while the image is built, so it starts about a third faster. In `prod`, pages, styles and scripts are compressed; API answers aren't (BREACH).
  - `render.yaml` is a Blueprint for Render's free plan (Singapore), with the database on Neon's free plan. Render makes the signing key; the database settings are pasted in when the Blueprint is created, never committed. It deploys a commit only after CI passes, and skips builds for changes to the docs alone.
  - Behind a proxy, `SERVER_FORWARDHEADERSSTRATEGY=native` lets the sign-in limit and HSTS see the visitor's address and HTTPS, trusting only a proxy on a private network. The health check is `/actuator/health/liveness`, which doesn't depend on the database, so a sleeping database doesn't restart the app.
  - `deploy/smoke-test.sh` checks a running site from outside without changing anything. CI has a new `docker` job: it builds the image, runs it with a 512 MB limit next to a throwaway database, and runs the smoke test.
  - Checked on Docker Desktop with a 512 MB limit: the smoke test passed; the 52 browser tests passed against the container; Edge showed no CSP violations or errors on 13 pages (light and dark, English and Hindi, signed out and in, with the map); at most 266 MB of memory; a start in 12 to 14 seconds on one CPU and about 3 minutes on a tenth of one.
  - Not tried on Render or Neon: that needs the user's own accounts. The steps are in [DEPLOYMENT.md](DEPLOYMENT.md#free-hosting-render-and-neon-optional).
  - Tests: 155 backend tests (10 new); the frontend didn't change.

---

## Backend phases (B0 to B7)

The plan for the rest of the backend is in [BACKEND_PLAN.md](BACKEND_PLAN.md): each phase's endpoints, tables, rules and tests.

- [x] **B0: the plan.** BACKEND_PLAN.md, with the phases in the order their dependencies need.
- [x] **B1: planning tools (product phase 4).** The parked Phase 4 backend, checked and pushed. See [Phase 4](#phase-4-planning-tools).
- [x] **B2: vendor studio (product phase 5), migration V12** (2026-12-30). See [PHASE5_API.md](PHASE5_API.md), which now matches the server:
  - the business profile in one save, with categories, service areas and a stale-save check (409 `CONCURRENT_UPDATE`);
  - photos kept in PostgreSQL behind a `MediaStorage` interface, so no paid storage is needed: the type is read from the file's bytes, EXIF, GPS and text metadata are removed without re-encoding, at most 5 MB, 24 photos a vendor (3 until an admin approves the business) and a server-wide cap (`EVENTORA_MEDIA_MAX_TOTAL_MB`, 300 by default). `GET /api/media/{id}` serves them with an ETag and a long cache;
  - services and packages: add, edit, pause and delete, with what bookings use kept (pause instead), and the starting price worked out again after every change;
  - the calendar: block a day with a private note, unblock it; past days can't change;
  - earnings: booked value, received, still due, refunded, by month, conversion and rating, all worked out in Java from bookings and payment records. Payments gain `confirmed_at`, so "received" counts a payment on the day it was confirmed;
  - verified reviews: only the booking's customer, once, after it is COMPLETED; the vendor replies publicly; the rating changes in the same transaction. `FLAGGED` reviews stay shown and `HIDDEN` ones don't count; reporting and hiding are B3's;
  - the vendor's choice of an `EXACT` map pin (`locationPrecision`) came in a small maps follow-up, under B5;
  - tests: 24 new backend tests (349 in total pass); a browser test in which a new vendor saves a tagline, adds a service and a package, uploads a photo, blocks a day, and opens earnings and reviews, each checked after a reload. The 1,122 frontend unit tests pass.
- [x] **B3: admin and complaints (product phase 7), migration V13** (2026-12-30). Users, vendor verification, categories, bookings and payments, review moderation, complaints, reports, settings and the activity log: 33 endpoints. `ai.dailyLimit` (20) sets B6's daily limit of model answers. See [Phase 7](#phase-7-admin-dashboard).
- [x] **B4: planning together (product phase 8), migration V14** (2026-12-28). See [API.md, "Planning together"](API.md#planning-together-phase-8):
  - the event team: the organiser invites someone by email as an editor or a viewer, changes roles, removes people and makes new links; members can leave. At most 20 people an event, the organiser included;
  - private invitation links: 32 random bytes, shown once to the organiser, with only the SHA-256 kept, valid for 14 days; a new link ends the old one. The link's page works signed out and masks the address. Joining needs the customer account the invitation was sent to, and declining needs no account. Both are limited per address like RSVP links, and the organiser gets a notification either way;
  - the shared shortlist: the organiser and editors add a vendor, or one of its active packages, with a note; every member likes or dislikes each option, with one vote each, also when people vote at the same moment. At most 50 options. An option no longer offered stays on the list without votes, and a deleted package takes its option with it;
  - who paid: an expense records which member paid it, and keeps the name if they leave;
  - every endpoint checks membership on the server (404 for anyone else), and nothing changes once the event is cancelled or completed. Deleting an event removes its team and shortlist;
  - no invitation email is sent: the organiser shares the link themselves;
  - tests: 27 new backend tests (325 in total pass), including votes and additions at the same moment; a browser test in which an organiser invites a friend, who joins in their own browser, both vote, and the organiser records who paid, plus the Team page on a phone. The 1,120 frontend unit tests pass.
- [x] **B5: maps from the vendor's address (product phase 8), migration V15** (2026-12-28). See [MAPS.md](MAPS.md):
  - `GET /api/vendors/{slug}` has `location` and the new `GET /api/vendors/map?bbox=` returns up to 200 pins with the search filters. The results map pins the vendors of the current page, and a pin opens their page; the vendor page draws its own pin;
  - the server looks up addresses with OpenStreetMap Nominatim, only when `EVENTORA_GEOCODING_ENABLED=true`: one queue, at most one request a second, an identifying User-Agent, only the address and city sent, once per address change, with backoff and pauses on errors;
  - privacy: `AREA` (the default) is rounded to about 1 km on the server, and the map search compares the rounded point. A location is shown only for the address it was looked up for. Demo vendors have none;
  - vendors choose a rough area or the exact spot under "On the map" in the studio profile (a follow-up on top of B2, 2026-12-30): an optional `locationPrecision` on the profile save, kept when left out, with the form recommending a rough area and warning against a home address. 2 new backend tests (351 in total pass) and 3 new frontend unit tests (1,125 in total pass);
  - tests: 52 new backend tests (298 in total pass), with a stub Nominatim server and a fake clock for the one-a-second queue; 5 new frontend unit tests (1,120 in total pass), and the results page test now covers the pin requests.
- [x] **B6: the AI assistant (product phase 6), migration V16** (2026-12-30). See [API.md, "/api/ai"](API.md#apiai):
  - seven endpoints: the status, free chat, six quick tools, past chats (list, open, delete) and adding a checklist answer to the event;
  - the model is Google Gemini on its free tier, called only from the server with `GEMINI_API_KEY` (optional) and `GEMINI_MODEL` (`gemini-flash-latest` by default). The key goes in a header, never in a URL or a log;
  - it works without a key: every quick tool has a built-in answer from Eventora's own data (the suggested services, the budget split, approved vendors in the event's city, the checklist planner), marked `FALLBACK`, and free chat says it's off;
  - privacy: the model gets the event's type, date, city, guest count and budget, never its title or anyone's name, email, phone or address. Emails and phone numbers typed into a question become `[email]` and `[phone]`;
  - every answer must be JSON that fits a schema. Java keeps the facts: amounts come from the budget service, vendor picks are real approved vendors, unknown services are dropped and timings are kept between today and the event;
  - limits: 20 answers a customer a day to start (the admin setting `ai.dailyLimit` since B3, India time; `EVENTORA_AI_DAILY_LIMIT=0` keeps the model off), counting only the answers that arrived; 60 requests a customer in 10 minutes; 100 messages in a chat. Google's own free-tier limit pauses the model for as long as Google asks, and an outage pauses it for a minute, while the quick tools keep answering;
  - a checklist answer is added once, by the organiser or an editor, skipping tasks already on the list, with due dates counted back from the event;
  - Hindi: quick tool answers and the model's replies follow the customer's language;
  - tests: 27 new backend tests (378 in total pass), including a stub Gemini server for good answers, broken ones, Google's 429 with its wait, an outage, the daily limit and what is sent; a browser test in which a customer, with AI off, gets a built-in checklist, adds it to the event once, finds the chat again after a reload and deletes it, plus the page on a phone. The 1,125 frontend unit tests pass.
- [x] **B7: final checks against the real server** (2026-12-30):
  - demo data for the new modules, loaded once and only with demo data on (never in `prod`). The demo customer's event, "Ananya's birthday party (demo)", now also has:
    - a co-planner on its team, a demo customer who joined as an editor (`coplanner@eventora.test`);
    - a ₹60,000 budget in 7 categories, with 3 expenses and who paid them;
    - the suggested checklist, with 4 tasks done;
    - a saved invitation;
    - 8 guest groups, with no phones or emails, so nothing is ever sent: 7 are invited, 4 are coming and 1 can't come;
    - a shortlist of 2 options that both planners voted on.

    The demo vendor has 2 blocked days. Everything goes through the real services. The new modules' tables have no `is_demo` column, so their rows count as demo through the demo event and the demo accounts, and every text says DEMO DATA. There are now 15 demo accounts;
  - browser tests for the B1–B6 pages that had none, so every new page now has one for its main path:
    - the maps (`maps.spec.ts`): the results map and a vendor's page, on desktop and phone, with OpenStreetMap never called;
    - the invitation designer and the card a guest sees (`invitation.spec.ts`);
    - the calendar files for the event and for a guest (in `planning-tools.spec.ts`);
  - changing the password (`PUT /api/users/me/password`), the last endpoint in [API.md](API.md) that wasn't built yet, in the account page's Security section. It asks for the current password and follows the sign-up rules, and the new one must differ from the current one. It ends every other sign-in of the account and keeps this device signed in, as "keep me signed in" was set. 5 wrong current passwords in 15 minutes pause it (signing in is not affected). Demo accounts keep their published password;
  - maps with geocoding off (the default): vendor pages show no location and the map no pins, even for points saved while it was on. With geocoding on, the public Nominatim server and the default User-Agent, the backend warns at startup to set `EVENTORA_GEOCODING_USER_AGENT`;
  - tests at that point: 16 new backend tests (419 in total pass), 7 new frontend unit tests (1,132 pass), and the whole browser suite against the real server (66 tests, on desktop and phone);
  - a security review of every server module, a dependency audit and a memory check within 512 MB. The findings, the fixes and the measurements are in [SECURITY.md](SECURITY.md#the-b7-review). Fixed, with tests:
    - request bodies are limited to 512 KB before anything reads them (photo uploads keep 5 MB): `413 PAYLOAD_TOO_LARGE`, `411 LENGTH_REQUIRED`;
    - sign-ups (30) and sign-ins (100) per client address in 15 minutes, with `Retry-After`. A password over 72 bytes is a field error instead of a server error;
    - photo uploads: three at once on the server and one at a time per vendor (`503 UPLOADS_BUSY`, `429 UPLOAD_IN_PROGRESS`);
    - photo space for vendors waiting for approval (4083f6f): until an admin approves a business it may have 3 photos, from a shared 50 MB pool inside the 300 MB cap (`EVENTORA_MEDIA_WAITING_MAX_TOTAL_MB`). Rejected and suspended vendors can't add photos but can still change and delete theirs, and their photos don't count toward the pool. New 409 codes: `MEDIA_LIMIT_UNTIL_APPROVED`, `MEDIA_WAITING_STORAGE_FULL`, `MEDIA_NOT_ALLOWED`. The photos page shows the limit that applies;
    - caps that hold when requests arrive at once: guests, expenses and checklist tasks are counted under the event's lock, and events (100) and saved vendors (200) under a lock per account. Asking for the suggested checklist twice at once adds it once;
    - the budget spreadsheet also guards the full-width formula signs, tabs and line breaks;
    - address lookups: no redirects, replies up to 64 KB, and at most 5 lookups a vendor in a day;
    - the AI assistant: the server waits for at most 3 answers at once and one per customer (`503 AI_BUSY`, `429 AI_IN_PROGRESS`), so the AI can't hold up the other pages. A call has 20 seconds in all (`504 AI_TIMEOUT`) and an answer at most 256 KB. An answer that came too late or couldn't be used counts toward the daily limit, and Google's own pause lasts at most 15 minutes. A customer keeps their 50 newest chats. A suspended customer is stopped at once, and someone who left an event no longer sees it in their chats. Phone numbers in any shape, email addresses and links are taken out of what goes to Google and of what comes back, vendors' names included. The Gemini address must be HTTPS, and the page says exactly what the AI gets;
    - smaller ones: tokens without an expiry are refused, a guest's calendar file no longer shows the event's id, and some errors no longer echo what was sent;
    - the B3 security follow-up (findings 1 to 8): every request with an access token reads the account again, so a suspension (`403 ACCOUNT_SUSPENDED`), a role change or a new password (`401 TOKEN_INVALID`) applies at once instead of within 15 minutes (`users.password_changed_at`, migration V17). A suspended vendor is hidden like an unlisted one. Free text refuses control characters and the invisible or direction-changing ones. A booking takes up to 100 counted payments, 20 of them waiting for the vendor, 20 refunds of one payment and 500 messages from each side. The demo customers can book only the demo vendors (`403 DEMO_BOOKING`). A body without a length gets the same 413 past 512 KB, and database errors no longer carry the row's values;
  - the dependency audit found no known vulnerabilities: `npm audit` for the frontend and the browser tests, and the backend's 173 Maven packages checked against OSV. The Docker image's system packages weren't scanned;
  - memory: the Docker image now gives the heap 40% of the memory and keeps no photo-sized buffer per request thread. Under the heaviest uploads and load measured it stayed at 436 MB, with the 512 MB limit never reached;
  - tests: 487 backend tests, 1,137 frontend unit tests and the whole browser suite against the real server (66 tests, on desktop and phone) pass. With the B3 follow-up: 542 backend tests and 1,138 frontend unit tests, and the browser suite again. With plain text on every free-text field (the vendor profile, services, packages, photo captions, calendar notes, events, guests, invitations, RSVP notes, checklist, budget, shortlist, team invitations, account names and admin reasons; one-line fields refuse U+2028 and U+2029 too, and a form refused only for such characters says to type the text again): 552 backend tests and 1,139 frontend unit tests. When a field breaks both a specific rule and the plain-text rule, the specific message is shown whatever order the checks run in ("Enter your name on one line."): 555 backend tests.

  Still open, and written up in [SECURITY.md](SECURITY.md#open): mainly that email addresses aren't confirmed, so an invitation link that someone else sees can be taken over, and some low findings. Deploying stays the user's call ([DEPLOYMENT.md](DEPLOYMENT.md)).

---

## The new look

- [x] **Every page restyled, free of cost** (2027-01-01). The rules are in [DESIGN.md](DESIGN.md), following the unslop method.
  - Fonts: Plus Jakarta Sans for the interface and Fraunces for titles, with Noto Sans and Noto Serif Devanagari for Hindi. All are under the SIL Open Font License and self-hosted through @fontsource. Icons are lucide (ISC). No paid fonts, images or services.
  - Quiet surfaces in tinted neutrals, one accent colour, 1px hairlines, three radii (10, 16 and 20px), weights 400 and 500, and sentence case. The calendar leaf (`ev-date-tile`) is the one signature detail. Gradients, glows, blobs, hover lifts and `!` in the interface text are gone.
  - Order of the work: the shared base; home, sign-in, join, the event guide and 404; RSVP, the planning team, the assistant and the account; vendors, the vendor profile, compare, favourites, reviews and complaints; the vendor studio and admin; bookings, the dashboards, events, messages and planning; and last the sign-in and register forms and the offline and update banners.
  - Translations: keys only added, never removed or renamed. Values that had a `!` were reworded in place in English and Hindi together.
  - Checks: axe finds nothing serious on the checked pages in light and dark. Pressed chips no longer fade their counts, which failed contrast. Tests: 555 backend tests, 1,147 frontend unit tests and the 66 browser tests pass.

---

## Known limitations (current)

- **Staying signed in needs one site.** The refresh cookie is `SameSite=Strict` and goes only to `/api/auth` on the same site, so the frontend and the API must be served from one site (as [DEPLOYMENT.md](DEPLOYMENT.md) describes).
- **The rate limiters are in memory.** The sign-in limits, the RSVP page's limit, the assistant's 10-minute limit, its 3 waiting places and its pause after a Gemini error, and the 5 address lookups a vendor a day reset when the backend restarts and are per instance, which is fine for a single server. The assistant's daily count is in the database.
- **The AI assistant needs a free Gemini key for real answers.** Without `GEMINI_API_KEY`, the quick tools give built-in answers and free chat is off. The Gemini calls were tested against a stub server that answers as Google's API documents; a real key wasn't used in the tests.
- **Temporary signing key in `dev`.** In the `dev` profile without `EVENTORA_JWT_SECRET`, a temporary key is generated, so logins end when the backend restarts.
- **Demo vendor images.** Demo vendor cover images are category photos, not photos of real businesses.
- **Emails are off unless set up.** Without `EVENTORA_MAIL=smtp` and a mail server, notifications appear only in the app (`dev` writes the emails to the log). Email addresses aren't confirmed when an account is registered, so an account made with someone else's address would email that person until they turn it off. See [EMAIL.md](EMAIL.md#limits).
- **Payments are records.** No money moves through Eventora and no gateway is connected. A customer can pay a vendor by UPI from the booking page, but that goes from bank to bank outside the app: Eventora can't check it, so it counts once the vendor confirms it.
- **The UPI panel needs an approved vendor.** A new vendor gets it once an admin approves them in the admin tools. The demo vendors never have it.
- **Completing a booking.** A vendor can mark a booking complete only once it has started. There is no automatic completion yet.
- **The rating filter finds no demo vendors.** Ratings come only from verified reviews of completed bookings, and the demo data has none, so the page says so instead of showing invented ratings.
- **Reviews need a completed booking.** A customer can review only after the vendor marks the booking complete, which is possible once it has started.
- **Hiding a review sends no notification.** A hidden review just leaves the vendor's page; neither the vendor nor the customer who wrote it gets a message about it.
- **Reporting a review has no button yet.** The server takes reports (`POST /api/reviews/{id}/flag`) and admins answer them under **Admin → Reviews**, but the review cards don't offer a Report button yet.
- **Invitation links are shared by hand.** The server sends no invitation email. The organiser copies the link, shown once, and shares it, for example on WhatsApp. A lost link is replaced with a new one.
- **Joining needs the invited address.** Only the customer account with the email the invitation was sent to can accept it. Email addresses aren't confirmed, so whoever registers that address first can accept a forwarded link (open in [SECURITY.md](SECURITY.md); send links only to the person invited).
- **Maps mostly place vendors by city.** Vendor pins need geocoding turned on (off by default), and an approved vendor with an address. Vendors save an address in the studio profile (since B2) and choose there between a rough area and the exact spot, and the demo vendors have none, so the demo shows approximate city areas only. See [MAPS.md](MAPS.md#limits).
- **Compare picks stay on one device.** They are kept in the browser (`localStorage`), not in the account. Favourites are saved in the database.
- **Offline means the app itself, not your data.** Without a connection the app opens and pages load, but nothing can be viewed or saved until the connection is back. This is on purpose, so old bookings or payments are never shown as current. The background videos aren't stored for offline use.
- **Installing on iPhone and iPad** is done from Safari's Share menu with "Add to Home Screen". iOS shows no install prompt of its own.
- **Older notifications stay in English.** Notifications saved before the follow-up "Server text in the reader's language" have no message code, so they are shown as they were written. Error explanations from the server are English too; Hindi pages show their own wording instead.
- **The service worker needs HTTPS** (or `localhost`) once deployed. Free hosts such as GitHub Pages, Netlify or Render provide it.
- **Browser tests run in Chromium only**, and cover only what the committed backend supports. Firefox and Safari aren't tested automatically.
- **Not deployed anywhere.** The one container and the Render and Neon settings are ready and tested locally, but nobody has deployed them yet: that needs the user's own accounts ([DEPLOYMENT.md](DEPLOYMENT.md#free-hosting-render-and-neon-optional)). On the free plans the site sleeps when nobody visits, and the first visit after that can take a few minutes. A new site starts empty: the demo accounts are never loaded in `prod`, an admin is made with one SQL line, and that admin approves new vendors in the admin tools.
- **The sign-in limit behind a proxy.** The backend counts failed sign-ins per email and address. With `SERVER_FORWARDHEADERSSTRATEGY=native` (set in `render.yaml`), it reads the visitor's address from a proxy on a private network; tested locally. Whether Render's proxy connects from such an address is only known after the first deploy. If it doesn't, every request has the proxy's address, and someone who knows an account's email can keep it from signing in for up to 15 minutes. See [SECURITY.md](SECURITY.md#open-items).
- **Security headers for the frontend.** The one-container image sends the Content Security Policy and the other headers itself, with the script hashes worked out at startup. When a separate web server serves the frontend instead, the headers have to be set there: [DEPLOYMENT.md](DEPLOYMENT.md#4-security-headers) has a policy that fits, and its script hashes have to be updated with each build.
- **The access token is kept in `localStorage`.** A script running on the site could read it and use it until it expires (15 minutes). The refresh token is in an `HttpOnly` cookie that scripts can't read. The app gives scripts no way in, and the Content Security Policy is a second line of defence.
