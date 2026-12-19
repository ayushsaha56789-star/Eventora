# Eventora: development progress

The phase plan is in [PROJECT_PLAN.md](PROJECT_PLAN.md#8-phased-implementation-checklist).

**Legend:**
- `[x]` done and tested
- `[~]` in progress
- `[ ]` not started

A feature is ticked only when it is connected to real application logic and covered by a test or a recorded manual check.

_Last updated: 2026-12-19_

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
- [~] GitHub Actions CI ([ci.yml](../.github/workflows/ci.yml)): backend `verify`, plus the frontend build and unit tests. It is ticked after the first green run on GitHub.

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
  - a JWT (HS256, 8 hours);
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
- [x] GSAP animations that respect `prefers-reduced-motion`.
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
- [ ] CI is green on GitHub. It is ticked after the first run.

---

## Phase 2: Vendor marketplace

- [~] Vendor detail
  - [x] API: `GET /api/vendors/{slug}`, with no contact details exposed (VendorDetailIntegrationTest)
  - [ ] Page `/vendors/:slug`
- [~] Full filters and sorting
  - [x] API: price range, guests (per-guest prices × guests, checked against one package), minimum rating and five sort orders (VendorSearchIntegrationTest)
  - [ ] Filter panel and sort menu on `/vendors`
- [~] Compare up to 3 packages
  - [x] API: `GET /api/packages/compare` (PackageCompareIntegrationTest)
  - [ ] Page `/compare`
- [~] Customer favourites
  - [x] API and V5 `favourites` table: idempotent, customers only, capped at 200 (FavouriteIntegrationTest)
  - [ ] Heart button and page `/app/favourites`
- [ ] Event type guide page `/events/:code` (uses the existing `GET /api/categories/events/{code}`)

## Phase 3: Core booking workflow

- [ ] Customer events
- [ ] Booking requests, quotations, and accept or reject
- [ ] A booking state machine that rejects invalid transitions
- [ ] Conflict prevention: transaction, row lock and a `btree_gist` exclusion constraint, with a concurrency test
- [ ] Simulated payments; payment status computed in Java from the ledger
- [ ] In-app notifications; a basic vendor inbox

## Phase 4: Planning tools

- [ ] Budget calculator (Java only), expenses, charts and export
- [ ] Checklist, calendar and `.ics` export
- [ ] Guests, invitations, RSVP and free `wa.me` share links

## Phase 5: Vendor dashboard

- [ ] Profile editing, media upload (validated, local storage), services and packages
- [ ] Availability, booking management, messaging, earnings, verified reviews

## Phase 6: AI assistant (optional Gemini)

- [ ] Backend-only Gemini calls, structured JSON, quick actions, vendor suggestions grounded in the database
- [ ] Usage limits, caching, and a fallback when there is no key or the quota is used up

## Phase 7: Admin dashboard

- [ ] Users, vendor verification, categories, bookings, payments, reviews, complaints, reports, settings and audit log

## Phase 8: Advanced polish

- [ ] Full Hindi coverage, collaboration and voting, maps (Leaflet and OpenStreetMap), PWA, dark mode, a performance pass

## Phase 9: Testing and deployment preparation

- [ ] Browser tests, security review, final documentation and a list of known limitations

---

## Known limitations (current)

- **No refresh token.** A login lasts 8 hours (`EVENTORA_JWT_EXPIRY`), then the user signs in again.
- **Existing tokens keep their role until they expire.** Changing a role or suspending a user takes full effect at token expiry. The account endpoints re-check suspension in the database on every call.
- **The login rate limiter is in memory.** It resets when the backend restarts and is per instance, which is fine for a single local server.
- **Temporary signing key in `dev`.** In the `dev` profile without `EVENTORA_JWT_SECRET`, a temporary key is generated, so logins end when the backend restarts.
- **Demo vendor images.** Demo vendor cover images are category photos, not photos of real businesses.
- **No email sending yet.** Email is optional, and later phases will log emails in development.
