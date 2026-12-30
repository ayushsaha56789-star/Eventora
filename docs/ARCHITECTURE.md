# Eventora — Architecture

## 1. Requirements summary

Eventora is a marketplace and a planning workspace in one product:

| Area | What it must do | Main roles |
|---|---|---|
| Discovery | Browse event types, search and filter vendors, compare packages, save favourites, see vendors on a map | Public, Customer |
| Booking (MVP) | Request a service or quotation, vendor responds, customer accepts, track status and payments | Customer, Vendor |
| Planning | Events, budget calculator, expenses, checklist, calendar, guests, invitations, RSVP, collaboration | Customer and collaborators |
| Vendor business | Profile, media, services and packages, availability, quotations, earnings, reviews | Vendor |
| Governance | Vendor verification, moderation, complaints, analytics, settings, audit log | Admin |
| Assistance | AI planner for plans, themes, checklists and explanations. Optional, and the app must work without it | Customer |

**Non-functional requirements:**
- Every stage of development costs nothing.
- The app runs fully on a local machine.
- Every external service is optional.
- Role-based security is enforced.
- The app is transactionally correct: no double-booking and no invalid status changes.
- The UI is responsive and accessible, respects reduced motion, and is ready for English and Hindi.

## 2. System architecture

```mermaid
flowchart LR
  subgraph Browser
    A[Angular 22 SPA<br/>Tailwind · ECharts · Leaflet]
  end
  subgraph Local machine / server
    B[Spring Boot 4.2 REST API<br/>Spring Security + JWT]
    C[(PostgreSQL 17)]
    F[/Local file storage<br/>uploads//]
  end
  subgraph Optional external services
    G[Gemini API]
    H[OpenStreetMap tiles<br/>+ Nominatim]
    I[SMTP e.g. Gmail]
    J[Razorpay test mode]
  end
  A -- "HTTPS JSON /api/*" --> B
  A -- "map tiles" --> H
  B -- JPA/Hibernate + Flyway --> C
  B --> F
  B -. optional .-> G
  B -. optional .-> I
  B -. optional .-> J
```

- **Frontend and backend are fully separate.** Angular talks to the backend only through `/api/*`. In development, the Angular dev server proxies `/api` to `localhost:8080`.
- **One site in production.** The optional `Dockerfile` puts both in one container: with `EVENTORA_WEB_DIR` set, the backend also serves the built app, with its security headers, on every path outside `/api` and the other server paths (`FrontendConfig`). Without it, a web server serves the app and passes `/api` on. Either way the browser calls `/api` on its own site, which the `SameSite=Strict` refresh cookie needs ([DEPLOYMENT.md](DEPLOYMENT.md)).
- **The backend is a modular monolith.** It has one deployable JAR, but its packages are split by business feature. Each feature has its own controller, service, repository, entities and DTOs, so modules can be pulled apart later if needed.
- **All business rules live in Java services.** This covers booking transitions, conflict checks, budget maths and permission checks. Controllers stay thin, and the frontend never decides business outcomes.
- **Database schema is versioned with Flyway** (`backend/src/main/resources/db/migration`). Hibernate only validates the schema (`ddl-auto=validate`) and never changes it.
- **Demo data is loaded by a Java seeder** that runs only when `eventora.demo-data.enabled=true`. Passwords are therefore hashed by the real `PasswordEncoder`. Every demo record has `is_demo = true` and is shown with a **DEMO** badge.

## 3. Folder structure

```
Eventora/
├── backend/                       Spring Boot REST API (Maven wrapper)
│   ├── src/main/java/com/eventora/
│   │   ├── EventoraBackendApplication.java
│   │   ├── common/                shared building blocks
│   │   │   ├── api/               ApiResponse, PageResponse, ApiError
│   │   │   ├── exception/         domain exceptions + GlobalExceptionHandler
│   │   │   ├── persistence/       AuditableEntity (createdAt/updatedAt)
│   │   │   └── web/               request-id logging filter
│   │   ├── config/                security, JWT, CORS, OpenAPI, app properties,
│   │   │                          serving the built app (FrontendConfig, EVENTORA_WEB_DIR)
│   │   ├── auth/                  register, login, JWT issuing, current user
│   │   ├── user/                  User, CustomerProfile, profile endpoints
│   │   ├── catalog/               EventCategory, VendorCategory, suggestions
│   │   ├── vendor/                VendorProfile, ServiceOffering, ServicePackage, media, map pins
│   │   ├── availability/          a vendor's busy days
│   │   ├── favourite/             saved vendors
│   │   ├── home/                  public homepage feed
│   │   ├── admin/                 admin endpoints (stats now, management in B3)
│   │   ├── demo/                  DEMO DATA seeder (toggle by property)
│   │   ├── event/                 Phase 3  events, members and their rights
│   │   ├── booking/               Phase 3  bookings and their state machine
│   │   ├── quotation/             Phase 3  quotations and their lines
│   │   ├── payment/               Phase 3  payment records
│   │   ├── message/               Phase 3  booking chat
│   │   ├── notification/          Phase 3  in-app notifications, optional emails
│   │   ├── budget/                Phase 4  budget plan, expenses, who paid, CSV export
│   │   ├── checklist/             Phase 4  tasks and suggested tasks
│   │   ├── calendar/              Phase 4  calendar files (.ics)
│   │   ├── guest/                 Phase 4  guests, invitation, public RSVP
│   │   ├── team/                  Phase 8  event team, private invitation links
│   │   ├── shortlist/             Phase 8  shared shortlist and votes
│   │   ├── geocoding/             Phase 8  optional address lookup (Nominatim)
│   │   ├── review/                Phase 5  verified reviews and vendor replies
│   │   └── ai/                    Phase 6  assistant: Gemini client, quick tools with fallbacks, checks, daily count
│   ├── src/main/resources/
│   │   ├── application.yml        env-driven config (no secrets committed)
│   │   └── db/migration/          Flyway SQL migrations V1..Vn
│   └── src/test/java/...          unit + integration tests (embedded PostgreSQL 17, no Docker)
├── frontend/                      Angular 22 SPA
│   ├── public/
│   │   ├── i18n/en.json, hi.json  all UI text (no hard-coded strings)
│   │   └── images/                optimised local photography (see CREDITS.md)
│   └── src/app/
│       ├── core/                  singletons: auth, http interceptors, guards, i18n, api models
│       ├── shared/                reusable UI: icons, cards, skeletons, reveal/counter directives
│       ├── layout/                public shell (navbar/footer), dashboard shell (sidebar)
│       └── features/
│           ├── home/              homepage + section components
│           ├── auth/              login, register
│           ├── vendors/           marketplace (listing now; detail/compare in Phase 2)
│           ├── customer/          customer dashboard + tools
│           ├── vendor/            vendor dashboard
│           ├── admin/             admin dashboard
│           └── account/           profile settings (all roles)
├── docs/                          plan, architecture, database, API, workflow, pages, progress
├── docker-compose.yml             OPTIONAL PostgreSQL container (host port 5433)
├── Dockerfile                     OPTIONAL one-container image: the backend also serves the built app
├── render.yaml                    OPTIONAL Render Blueprint (free plan), with the database on Neon
├── deploy/smoke-test.sh           read-only checks of a running site (headers, caching, API)
├── .env.example                   every configurable value, no real secrets
├── .github/workflows/ci.yml       backend tests (embedded PostgreSQL) + frontend tests/build
│                                  + browser tests + the image built and smoke-tested
└── README.md
```

## 4. Cross-cutting design

### API conventions
- Base path `/api`. The style is JSON in and JSON out, and the server keeps no session state.
- Success responses use one envelope: `{ "success": true, "data": …, "message": null, "timestamp": … }`.
- Paginated `data` looks like `{ "items": [], "page": 0, "size": 12, "totalItems": 0, "totalPages": 0 }`.
- Error responses: `{ "success": false, "error": { "code": "VALIDATION_FAILED", "message": "…", "fields": { "email": "…" } }, "path": "…", "timestamp": … }`.
- Status codes:

  | Code | Meaning |
  |---|---|
  | 200 / 201 / 204 | Success |
  | 400 | Validation failed |
  | 401 | Not authenticated |
  | 403 | Wrong role, or not allowed on this event or resource |
  | 404 | Not found |
  | 409 | Duplicate, booking conflict, or invalid status transition |
  | 422 | Business rule violated |
  | 429 | Rate limited |
  | 500 | Unexpected error |

- OpenAPI/Swagger UI is at `/swagger-ui.html` and the spec at `/v3/api-docs`.

### Security
- Passwords are hashed with **BCrypt** (delegating encoder).
- **JWT access tokens** are HS256, signed with `EVENTORA_JWT_SECRET`. The token claims are `sub` (user id), `email`, `name` and `role`.
  - In the `dev` profile, if no secret is set, a random temporary secret is generated and a warning is logged.
  - In any other profile, a missing secret stops the app from starting.
- Spring Security resource-server validates the token, and the `role` claim is mapped to `ROLE_*` authorities.
- Two layers of authorisation:
  1. **URL rules:** `/api/admin/**` requires ADMIN, and the vendor-only endpoints require VENDOR.
  2. **Ownership and event-permission checks in services:** the `EventMember` role of OWNER, EDITOR or VIEWER controls what each user can do on an event. This prevents users from reading or changing other people's records (IDOR).
- Every request is validated with Bean Validation, and the database adds `CHECK` and `UNIQUE` constraints.
- Uploads (Phase 5) are restricted by MIME type and file size, stored under random names outside the web root, and served through a controller.
- Secrets come only from environment variables or a git-ignored `.env`. The Gemini key exists only on the backend.

### Frontend
- Standalone components, signals, zoneless change detection, and lazy-loaded feature routes.
- Functional route guards: `authGuard`, `guestGuard`, and `roleGuard('CUSTOMER' | 'VENDOR' | 'ADMIN')`.
- HTTP interceptors attach the JWT and handle 401 (log out and redirect to login).
- Design tokens are defined in Tailwind v4 `@theme` in `styles.css`. Component styles use SCSS.
- i18n uses `@ngx-translate`, with JSON files in `public/i18n/`. The chosen language is saved per user and updates `<html lang>`.
- Motion:
  - Reveals and counters are small directives built on the browser's own IntersectionObserver and Web Animations API, with no animation library. They never read layout, so they add no layout work however many a page has.
  - Hover and zoom effects are pure CSS.
  - Page transitions use the View Transitions API.
  - Everything is turned off under `prefers-reduced-motion`.
- Fonts are self-hosted with Fontsource, so the app makes no third-party font requests: Plus Jakarta Sans (UI), Fraunces (display), Noto Sans Devanagari (Hindi).

### Data integrity highlights (detail in BOOKING_WORKFLOW.md)
- The booking state machine is enforced in Java, and every transition is recorded in `booking_status_history`.
- Bookings use optimistic locking (`@Version`), so two people changing the same booking at once can't overwrite each other.
- A PostgreSQL **exclusion constraint** stops two CONFIRMED bookings from overlapping for the same vendor, even under concurrent requests.
- All money uses `NUMERIC(12,2)` and `BigDecimal`. Floating-point numbers are never used for money.

## 5. External services and free-tier limitations

Nothing below is required to run Eventora locally. The app checks each optional service at startup and turns the feature off cleanly when it isn't configured.

| Service | Used for | Cost / free tier | Limitations & how Eventora handles them |
|---|---|---|---|
| **PostgreSQL 17** (native install, or the optional Docker image) | Main database | Free, open source | None. Native install on port 5432, or `docker compose up -d db` on port 5433. Tests use an embedded PostgreSQL. |
| **Docker Desktop** | OPTIONAL: runs PostgreSQL in a container, or tries the one-container image | Free for personal use, education and small businesses | Larger companies (over 250 staff or over $10M revenue) need a paid Docker licence. Alternative: install PostgreSQL natively |
| **Gemini API** (Phase 6) | AI assistant | Free tier with a quota (requests per minute and per day, which Google changes over time) | Optional (`GEMINI_API_KEY`). Without a key, or when a limit is reached, the quick tools answer from Eventora's own data and only free chat is off.<br>Free-tier prompts may be used by Google to improve its products, so only event details are sent, never names, emails, phones or addresses.<br>A daily count per customer in the database (20 answers by default), a 10-minute limit, and a pause for as long as Google asks after its 429.<br>Answers must fit a JSON schema; amounts and vendors come from the database.<br>The key stays on the backend only, in a header. |
| **OpenStreetMap tiles** (Phase 8) | Map background via Leaflet | Free | The tile usage policy forbids heavy use and bulk downloads, and attribution is required. Fine for development and small demos. Production should use a tile provider's free plan or self-hosted tiles, which is a config change only |
| **Nominatim geocoding** (Phase 8, B5) | OPTIONAL: an approved vendor's address → a map pin | Free | At most 1 request per second, a valid User-Agent is required, and autocomplete-style use is not allowed. Off by default (`EVENTORA_GEOCODING_ENABLED`). The server looks up an address once per change, from one queue at most once a second, keeps the result and backs off on errors. Vendors can't place the pin by hand. See [MAPS.md](MAPS.md) |
| **Unsplash / Pexels images** | Marketing and demo photography | Free under their licences | Downloaded, optimised to WebP and stored locally under `frontend/public/images`. Credits are listed in `CREDITS.md`. Unsplash+ (paid) images are excluded |
| **Gmail SMTP or another free SMTP** | Optional notification emails | Free | Needs an app password, and Gmail caps sending at about 500 emails a day. Email is **off by default** (`EVENTORA_MAIL`, see [EMAIL.md](EMAIL.md)); `dev` writes them to the log, and a local mail catcher (Mailpit) can show them. In-app notifications always work |
| **WhatsApp `wa.me` links** (Phase 4) | Sharing invitations | Free (just a URL) | No delivery tracking and no automation. The user's own WhatsApp opens with the message ready to send |
| **UPI pay links** (follow-up 4) | Paying a vendor | Free: a `upi://pay` link, and a QR code drawn in the browser (`qrcode-generator`, MIT licence) | The money goes straight from the customer's bank to the vendor's. Eventora can't check it, so the vendor confirms each payment ([BOOKING_WORKFLOW.md](BOOKING_WORKFLOW.md#paying-by-upi)) |
| **Razorpay test mode** (optional, not built) | Demo online payment | Free test keys; no real money moves | Not built. Payments are records, and UPI pay links cover real payments for free |
| **GitHub + GitHub Actions** | Code hosting and CI | Free: unlimited minutes for public repos, 2,000 minutes a month for private repos | CI caches Maven and npm downloads to stay within the limits |
| **Render** (follow-up 5, not tried yet) | OPTIONAL public site: the one container, from `render.yaml` | Free web service: 512 MB, 0.1 CPU, 750 hours a month, and the workspace's build minutes | Sleeps after 15 minutes without visitors, so the next visit waits for the app to start (about 3 minutes measured at 0.1 CPU). Files on the container are lost on a restart; Eventora keeps everything in the database. Free Render databases expire after 30 days, so the database is on Neon |
| **Neon** (follow-up 5, not tried yet) | OPTIONAL database for the public site | Free plan, no card: 1 GB, 100 CU-hours a month per project, 5 GB sent out | Sleeps after 5 minutes without queries. At the limit, compute stops until the next month; nothing is deleted. A pinger that keeps the site awake would use up the hours, so the guide says not to use one ([DEPLOYMENT.md](DEPLOYMENT.md#what-the-free-plans-allow)) |
