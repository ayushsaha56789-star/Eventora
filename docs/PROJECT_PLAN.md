# Eventora — Project Plan

> All-in-one event planning and booking platform: discover vendors, compare packages, request quotations, book services, plan budgets, manage guests and invitations, and get help from an AI assistant.

| | |
|---|---|
| Version | 1.0 (Phase 0) |
| Last updated | 2026-12-19 |
| Progress checklist | [PROGRESS.md](PROGRESS.md) |
| Repository | https://github.com/ayushsaha56789-star/Eventora |

---

## 1. Requirements analysis

### 1.1 What the product must do
Eventora connects **customers** who are planning an occasion with **vendors** who provide services for it. An **administrator** keeps the marketplace trustworthy. The core value is one place to go from "I want to plan X" to confirmed bookings with a known budget.

| Area | Key requirement | Where it is handled |
|---|---|---|
| Event types | Personal, wedding, college, traditional/religious, corporate and custom events. Each type comes with suggested services, budget categories and a checklist. | `event_categories` + suggestion and template tables (Phase 1 seed, Phase 4 use) |
| Marketplace | Vendor search, filters, profiles, packages, compare up to 3, favourites | Phase 2 |
| Booking MVP | The 15-step request → quotation → acceptance → confirmation → payment tracking flow, every step stored in the DB | Phase 3 (top priority) |
| Integrity | Valid status transitions only; no conflicting confirmed bookings; transactions and concurrency control | Phase 3 (state machine + DB exclusion constraint + locks) |
| Planning tools | Budget calculator (Java logic), expenses, checklist, calendar + `.ics` export, guests, invitations, RSVP | Phase 4 |
| Vendors | Business profile, media, services/packages, availability, enquiries, quotations, earnings, reviews | Phase 5 |
| AI | Gemini through the backend only, structured JSON, validated, rate-limited, cached, with a fallback | Phase 6 |
| Admin | Users, vendor verification, categories, bookings, payments, reviews, complaints, reports, settings, audit log | Phase 7 |
| Polish | Hindi, collaboration, maps, WhatsApp sharing, PWA, dark mode, animations | Phase 8 |
| Quality | Tests, security review, CI, documentation | Every phase, finalised in Phase 9 |

### 1.2 Non-functional requirements
- **Zero cost:** every dependency is free and open source, and every external service is optional. The app runs fully on one laptop.
- **Honest data:** sample vendors, prices, ratings and reviews are flagged `is_demo = true` in the database and show a **DEMO DATA** badge in the UI. Nothing claims to be real.
- **Security:**
  - BCrypt password hashes and JWT authentication;
  - role checks *and* ownership checks on every protected endpoint;
  - secrets only in environment variables, never in Angular or Git.
- **Responsive and accessible:** dedicated layouts for mobile, tablet, laptop and desktop. Keyboard-accessible forms, visible focus states, and `prefers-reduced-motion` respected.
- **Bilingual:** English and Hindi from Phase 1, with no UI text hard-coded in components.
- **Resilient:** the app keeps working when Gemini, email or maps are unavailable.

### 1.3 Key decisions

| Decision | Choice | Reason |
|---|---|---|
| Repo layout | Monorepo: `backend/` + `frontend/` + `docs/` | One clone, one CI, docs next to code |
| Backend | Java 21, Spring Boot 4.2, Maven wrapper | Requested stack; the wrapper means nothing to install |
| Database | PostgreSQL 17, installed natively on Windows | The user chose a native install (no Docker). The `btree_gist` exclusion constraint stops double-bookings at DB level. |
| Schema changes | Flyway SQL migrations, Hibernate `ddl-auto=validate` | Versioned and reviewable. Hibernate never changes the schema by itself. |
| Auth | Stateless JWT (HS256) via Spring Security's resource server; BCrypt | Standard Spring components, no custom crypto |
| Tests (backend) | JUnit 5 + Spring Boot test + **embedded PostgreSQL** (zonky) | Real PostgreSQL behaviour with no Docker needed, locally or in CI |
| Frontend | Angular 22 (standalone components, signals, zoneless), Tailwind CSS 4 + SCSS | Requested stack, current Angular |
| Translations | Runtime JSON translations (`public/i18n/en.json`, `hi.json`) | Language switch without rebuild; more Indian languages can be added by adding files |
| Demo data | Flyway *repeatable* script in a separate `db/demo` location, on by default for development | Turn it off for a clean database (`EVENTORA_DEMO_DATA=false`) |
| Payments | Simulated payment ledger; Razorpay test mode optional later | No real money and no paid service |
| Files | Uploads stored on the local disk (`EVENTORA_STORAGE_DIR`), validated type and size | No Cloudinary or other paid storage |

---

## 2. Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["Angular 22 SPA<br/>Tailwind · ECharts · Leaflet"]
  end
  subgraph Local["Developer machine / server"]
    API["Spring Boot 4.2 API<br/>REST + JWT"]
    DB[("PostgreSQL 17")]
    FS[["Local file storage<br/>(uploads)"]]
  end
  SPA -- "HTTPS JSON /api/**<br/>Authorization: Bearer JWT" --> API
  API -- "JPA / Hibernate<br/>Flyway migrations" --> DB
  API --> FS
  API -. "optional" .-> GEM["Gemini API<br/>(free tier)"]
  API -. "optional" .-> SMTP["Gmail SMTP<br/>(email)"]
  SPA -. "map tiles" .-> OSM["OpenStreetMap tiles"]
  API -. "geocoding, cached" .-> NOM["Nominatim"]
  SPA -. "share link" .-> WA["wa.me links"]
```

### 2.1 Backend layering
Each feature lives in its own package, and inside a package the layering is strict:

```
Controller (HTTP, validation, DTOs)  →  Service (business rules, @Transactional)  →  Repository (Spring Data JPA)  →  PostgreSQL
```

- Controllers never touch repositories directly. Entities never leave the service layer: controllers return DTOs (Java `record`s).
- **Business rules live in Java services:** booking transitions, budget maths, permission checks and payment status. The AI layer only *explains* numbers that Java calculated.
- A global `@RestControllerAdvice` turns every exception into the same error shape (section 6.1).
- Security has two layers:
  1. `SecurityFilterChain` decides who can call an endpoint at all (public, authenticated, or a role);
  2. services check **ownership**, for example "this booking belongs to this vendor" or "this user is an EDITOR of this event".

### 2.2 Frontend architecture
- **Standalone components and lazy routes**, one route tree per area: public, `/app` (customer), `/vendor` and `/admin`. Guards check that the user is logged in and has the right role.
- **Services per API group** (`AuthService`, `CatalogService`, `VendorService`, …) return typed models, and component state is kept in signals.
- **HTTP interceptors** attach the JWT and normalise errors. A 401 logs the user out, and a 403 shows a friendly message.
- **Design system:**
  - design tokens (colours, radii, shadows, fonts) are defined once in Tailwind's `@theme` (`src/styles.css`);
  - reusable UI pieces live in `shared/ui`;
  - SCSS is used for component-specific styles.
- **Animations:** a `reveal` directive and a `countUp` directive, built on IntersectionObserver and the Web Animations API (no animation library). Both switch off under `prefers-reduced-motion`.
- **i18n:** a translation service with a `t` pipe. The language choice is saved in the browser and sent to the API as `Accept-Language`.

### 2.3 Folder structure

```
Eventora/
├── backend/                         Spring Boot API (Maven wrapper: mvnw / mvnw.cmd)
│   ├── src/main/java/com/eventora/
│   │   ├── EventoraApplication.java
│   │   ├── common/                  ApiResponse, error handling, base entity, utilities
│   │   ├── config/                  security, JWT, OpenAPI, CORS, JPA auditing
│   │   ├── auth/                    register, login, JWT issuing, current user
│   │   ├── user/                    User, CustomerProfile, profile endpoints
│   │   ├── catalog/                 EventCategory, VendorCategory, suggestions, checklist templates
│   │   ├── vendor/                  VendorProfile, media, availability, search          (P1–P5)
│   │   ├── offering/                Service, ServicePackage, comparison                  (P1–P5)
│   │   ├── event/                   Event, EventMember, schedule, shortlist              (P3, P8)
│   │   ├── booking/                 Booking, state machine, Quotation, Payment           (P3)
│   │   ├── planning/                Budget, BudgetCategory, Expense, Task                (P4)
│   │   ├── guest/                   Guest, Invitation, RSVP                              (P4)
│   │   ├── messaging/               Message, Notification                                (P3, P5)
│   │   ├── review/                  Review                                               (P5)
│   │   ├── ai/                      Gemini client, prompts, validation, usage            (P6)
│   │   └── admin/                   admin endpoints, complaints, settings, activity log (P7)
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   ├── db/migration/            V1__…sql, V2__…sql   (schema; always applied)
│   │   └── db/demo/                 R__demo_data.sql     (DEMO DATA; development only)
│   └── src/test/java/com/eventora/  unit + integration tests (embedded PostgreSQL)
├── frontend/                        Angular 22 app
│   ├── src/app/
│   │   ├── core/                    auth, api, i18n, interceptors, guards, models
│   │   ├── shared/                  ui kit (buttons, cards, badges, skeletons), directives, pipes
│   │   ├── layout/                  public layout (navbar/footer), dashboard layout (sidebar/topbar)
│   │   └── features/
│   │       ├── home/                homepage and its sections
│   │       ├── auth/                login, register (customer / vendor)
│   │       ├── marketplace/         vendor search, vendor detail, compare           (P1–P2)
│   │       ├── customer/            dashboard, events, bookings, planning tools     (P1–P4)
│   │       ├── vendor/              vendor dashboard                                (P1, P5)
│   │       ├── admin/               admin dashboard                                 (P1, P7)
│   │       ├── assistant/           AI assistant                                    (P6)
│   │       └── invitation/          public invitation + RSVP page                   (P4)
│   ├── src/styles.css               Tailwind + design tokens
│   └── public/                      images, i18n JSON, icons
├── docs/
│   ├── PROJECT_PLAN.md              this document
│   ├── PROGRESS.md                  development progress checklist
│   └── reports/                     phase PDF reports (local only, not committed)
├── scripts/                         local database setup helpers
├── .github/workflows/ci.yml         CI: backend tests + frontend build/tests
├── docker-compose.yml               OPTIONAL PostgreSQL container for people who use Docker
├── .env.example                     every configurable setting, with safe placeholders
└── README.md
```

---

## 3. Database design

PostgreSQL, created and changed only by Flyway migrations.

**Conventions:**
- every table has `id BIGINT GENERATED ALWAYS AS IDENTITY`, `created_at` and `updated_at` (`timestamptz`);
- tables that are updated concurrently also have `version` (optimistic locking);
- money is `NUMERIC(12,2)` in INR;
- enums are stored as `VARCHAR` with `CHECK` constraints;
- emails are stored lower-case with a unique index;
- foreign keys are indexed.

### 3.1 Entity list

| # | Entity (table) | Purpose | Key relationships | Phase |
|---|---|---|---|---|
| 1 | **User** (`users`) | Login account: email, password hash, name, phone, role, status, language | 1:1 CustomerProfile / VendorProfile | 1 |
| 2 | **CustomerProfile** (`customer_profiles`) | City, avatar, preferences | `user_id` unique FK | 1 |
| 3 | **VendorProfile** (`vendor_profiles`) | Business name, slug, description, city, location, status (PENDING / APPROVED / REJECTED / SUSPENDED), rating summary, `is_demo` | `user_id` unique FK; M:N VendorCategory via `vendor_profile_categories` | 1 |
| 4 | **Event** (`events`) | Customer's occasion: category, title, date and time, city, venue, guest count, total budget, status | FK owner (User), FK EventCategory | 3 |
| 5 | **EventCategory** (`event_categories`) | Event type in a group (PERSONAL, WEDDING, COLLEGE, TRADITIONAL, CORPORATE, CUSTOM), bilingual names, image, trending flag | M:N VendorCategory via `event_category_services` (suggested services + default budget share %) | 1 |
| 6 | **EventMember** (`event_members`) | Collaborator with role OWNER / EDITOR / VIEWER and invite status | FK Event, FK User (nullable until accepted); unique (event, user) | 3 (owner row) / 8 |
| 7 | **VendorCategory** (`vendor_categories`) | Venue, caterer, decorator, photographer… with comparison attributes | M:N VendorProfile, M:N EventCategory | 1 |
| 8 | **Service** (`services`) | What a vendor offers in a category, e.g. "Wedding photography" | FK VendorProfile, FK VendorCategory | 1 (demo) / 5 |
| 9 | **ServicePackage** (`service_packages`) | Priced tier: price, price type (FIXED / PER_GUEST / PER_HOUR / PER_DAY), guest range, duration, inclusions, extra charges, cancellation policy, advance %, `is_demo` | FK Service | 1 (demo) / 2 / 5 |
| 10 | **VendorAvailability** (`vendor_availability`) | Dates or time slots a vendor blocks | FK VendorProfile | 3 |
| 11 | **Booking** (`bookings`) | A customer's request to a vendor for an event: slot, status, agreed amount, advance, payment status, `version` | FK Event, FK customer (User), FK VendorProfile, FK ServicePackage (nullable) | 3 |
| 12 | **Quotation** (`quotations`) | Versioned price offer: line items, discount, total, advance, valid until, status (SENT / ACCEPTED / DECLINED / SUPERSEDED / EXPIRED) | FK Booking; unique (booking, version_no) | 3 |
| 13 | **Message** (`messages`) | Customer–vendor conversation per booking | FK Booking, FK sender (User) | 5 |
| 14 | **Payment** (`payments`) | Ledger entry: ADVANCE / INSTALLMENT / FINAL / REFUND, method, reference | FK Booking, FK recorded_by (User) | 3 |
| 15 | **Budget** (`budgets`) | Event budget total and guest basis | FK Event (unique, 1:1) | 4 |
| 16 | **BudgetCategory** (`budget_categories`) | Planned allocation per service category | FK Budget, FK VendorCategory (nullable) | 4 |
| 17 | **Expense** (`expenses`) | Actual cost: amount, paid amount, due date, paid by (shared expenses) | FK Event, FK BudgetCategory, FK Booking (nullable), FK EventMember (nullable) | 4 |
| 18 | **Task** (`tasks`) | Checklist item: due date, priority, status, assignee, reminder | FK Event, FK EventMember (assignee, nullable) | 4 |
| 19 | **Guest** (`guests`) | Invited person, group, plus-ones, personal RSVP token | FK Event | 4 |
| 20 | **RSVP** (`rsvps`) | Response: attending / declined, attendee count, dietary preference | FK Invitation, FK Guest (nullable for public-link replies) | 4 |
| 21 | **Invitation** (`invitations`) | Digital invitation: template, texts, colours, public slug, RSVP settings | FK Event | 4 |
| 22 | **Review** (`reviews`) | Rating 1–5, comment, vendor reply. `verified = true` only when written for a COMPLETED booking. | FK Booking (unique), FK VendorProfile, FK customer (User) | 5 |
| 23 | **Notification** (`notifications`) | In-app notification: type, title, body, link, read time | FK User | 3 |
| 24 | **AIConversation** (`ai_conversations` + `ai_messages`) | Chat sessions and messages with token counts, structured payload, cache flag | FK User, FK Event (nullable) | 6 |
| 25 | **AdminActivityLog** (`admin_activity_logs`) | Who did what to which record, and when | FK admin (User) | 7 |

**Supporting tables**

| Table | Purpose | Phase |
|---|---|---|
| `vendor_profile_categories` | Vendor ↔ service categories (M:N) | 1 |
| `event_category_services` | Event type ↔ suggested vendor categories, with `budget_share_percent`, `essential`, `priority` | 1 |
| `checklist_templates` | Default tasks per event type: days before the event, priority, linked vendor category | 1 (seed) / 4 |
| `vendor_service_areas` | Cities and areas a vendor serves | 2 |
| `vendor_media` | Cover, logo, gallery and portfolio images | 2 / 5 |
| `favourites` | Customer ↔ vendor (unique pair) | 2 |
| `booking_status_history` | Audit trail of every booking transition | 3 |
| `event_schedule_items` | Timeline entries for the event day | 4 |
| `shortlist_items`, `shortlist_votes` | Shared shortlist and member votes | 8 |
| `complaints` | Customer/vendor complaints for admins | 7 |
| `platform_settings` | Key–value platform configuration | 7 |
| `stored_files` | Metadata for uploaded files | 5 |

### 3.2 Relationship diagrams
The diagrams are split by area so they stay readable. Only key columns are shown.

**Identity, catalogue and vendors**

```mermaid
erDiagram
  USERS ||--o| CUSTOMER_PROFILES : "has"
  USERS ||--o| VENDOR_PROFILES : "owns"
  VENDOR_PROFILES }o--o{ VENDOR_CATEGORIES : "vendor_profile_categories"
  EVENT_CATEGORIES }o--o{ VENDOR_CATEGORIES : "event_category_services"
  EVENT_CATEGORIES ||--o{ CHECKLIST_TEMPLATES : "defines"
  VENDOR_PROFILES ||--o{ SERVICES : "offers"
  VENDOR_CATEGORIES ||--o{ SERVICES : "classifies"
  SERVICES ||--o{ SERVICE_PACKAGES : "priced as"
  VENDOR_PROFILES ||--o{ VENDOR_MEDIA : "shows"
  VENDOR_PROFILES ||--o{ VENDOR_SERVICE_AREAS : "serves"
  VENDOR_PROFILES ||--o{ VENDOR_AVAILABILITY : "blocks"
  USERS ||--o{ FAVOURITES : "saves"
  VENDOR_PROFILES ||--o{ FAVOURITES : "saved in"

  USERS {
    bigint id PK
    varchar email UK
    varchar password_hash
    varchar full_name
    varchar role "CUSTOMER|VENDOR|ADMIN"
    varchar status "ACTIVE|SUSPENDED"
    varchar preferred_language
  }
  VENDOR_PROFILES {
    bigint id PK
    bigint user_id FK,UK
    varchar business_name
    varchar slug UK
    bigint primary_category_id FK
    varchar city
    varchar status "PENDING|APPROVED|REJECTED|SUSPENDED"
    numeric rating_avg
    boolean is_demo
  }
  SERVICE_PACKAGES {
    bigint id PK
    bigint service_id FK
    varchar name
    numeric price
    varchar price_type
    jsonb inclusions
    jsonb additional_charges
    boolean is_demo
  }
  EVENT_CATEGORIES {
    bigint id PK
    varchar code UK
    varchar group_code
    varchar name_en
    varchar name_hi
    boolean trending
  }
```

**Events, collaboration and planning**

```mermaid
erDiagram
  USERS ||--o{ EVENTS : "owns"
  EVENT_CATEGORIES ||--o{ EVENTS : "types"
  EVENTS ||--o{ EVENT_MEMBERS : "shared with"
  USERS ||--o{ EVENT_MEMBERS : "joins as"
  EVENTS ||--o| BUDGETS : "has"
  BUDGETS ||--o{ BUDGET_CATEGORIES : "split into"
  EVENTS ||--o{ EXPENSES : "records"
  BUDGET_CATEGORIES ||--o{ EXPENSES : "groups"
  EVENTS ||--o{ TASKS : "checklist"
  EVENT_MEMBERS ||--o{ TASKS : "assigned"
  EVENTS ||--o{ EVENT_SCHEDULE_ITEMS : "timeline"
  EVENTS ||--o{ GUESTS : "invites"
  EVENTS ||--o{ INVITATIONS : "publishes"
  INVITATIONS ||--o{ RSVPS : "collects"
  GUESTS ||--o{ RSVPS : "responds"
  EVENTS ||--o{ SHORTLIST_ITEMS : "shortlists"
  SHORTLIST_ITEMS ||--o{ SHORTLIST_VOTES : "voted"

  EVENTS {
    bigint id PK
    bigint owner_id FK
    bigint category_id FK
    varchar title
    date event_date
    varchar city
    int guest_count
    numeric total_budget
    varchar status
  }
  EVENT_MEMBERS {
    bigint id PK
    bigint event_id FK
    bigint user_id FK
    varchar role "OWNER|EDITOR|VIEWER"
    varchar status "INVITED|ACCEPTED"
  }
  RSVPS {
    bigint id PK
    bigint invitation_id FK
    bigint guest_id FK
    varchar response "ATTENDING|DECLINED"
    int attendee_count
    varchar dietary_preference
  }
```

**Bookings, payments and engagement**

```mermaid
erDiagram
  EVENTS ||--o{ BOOKINGS : "needs"
  USERS ||--o{ BOOKINGS : "requests"
  VENDOR_PROFILES ||--o{ BOOKINGS : "receives"
  SERVICE_PACKAGES ||--o{ BOOKINGS : "for"
  BOOKINGS ||--o{ QUOTATIONS : "versions"
  BOOKINGS ||--o{ PAYMENTS : "ledger"
  BOOKINGS ||--o{ BOOKING_STATUS_HISTORY : "audit"
  BOOKINGS ||--o{ MESSAGES : "thread"
  BOOKINGS ||--o| REVIEWS : "reviewed once"
  USERS ||--o{ NOTIFICATIONS : "receives"
  USERS ||--o{ AI_CONVERSATIONS : "chats"
  AI_CONVERSATIONS ||--o{ AI_MESSAGES : "contains"
  USERS ||--o{ ADMIN_ACTIVITY_LOGS : "performs"
  USERS ||--o{ COMPLAINTS : "raises"

  BOOKINGS {
    bigint id PK
    varchar booking_number UK
    bigint event_id FK
    bigint customer_id FK
    bigint vendor_id FK
    bigint package_id FK
    timestamptz start_at
    timestamptz end_at
    varchar status
    numeric agreed_amount
    numeric advance_amount
    varchar payment_status
    int version
  }
  QUOTATIONS {
    bigint id PK
    bigint booking_id FK
    int version_no
    jsonb line_items
    numeric total_amount
    date valid_until
    varchar status
  }
  PAYMENTS {
    bigint id PK
    bigint booking_id FK
    numeric amount
    varchar type "ADVANCE|INSTALLMENT|FINAL|REFUND"
    varchar method
    timestamptz paid_at
  }
  REVIEWS {
    bigint id PK
    bigint booking_id FK,UK
    bigint vendor_id FK
    smallint rating
    boolean verified
  }
```

### 3.3 Important constraints and indexes
- `users`: unique index on `lower(email)`; `CHECK (role IN (…))`.
- `vendor_profiles`: unique `slug`, unique `user_id`; index `(status, city)` for search.
- `service_packages`: `CHECK (price >= 0)`; `CHECK (min_guests <= max_guests)`; index `(service_id, active)`.
- `bookings`:
  - unique `booking_number`; `CHECK (end_at > start_at)`;
  - indexes `(vendor_id, status, start_at)` and `(customer_id, created_at)`;
  - **double-booking guard:** `EXCLUDE USING gist (vendor_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status = 'CONFIRMED')`, using `btree_gist`.
- `quotations`: unique `(booking_id, version_no)`.
- `reviews`: unique `booking_id` (one review per booking); `CHECK (rating BETWEEN 1 AND 5)`.
- `favourites`: unique `(user_id, vendor_id)`.
- `event_members`: unique `(event_id, user_id)` and unique `(event_id, lower(invited_email))`.
- `invitations`: unique `public_slug`; `guests`: unique `rsvp_token`.
- `notifications`: index `(user_id, read_at, created_at DESC)`.

### 3.4 Validation rules (enforced in DTOs, then again by DB constraints)
- **Passwords:** 8–72 characters (BCrypt limit), at least one letter and one digit.
- **Contact details:** email in RFC format and max 254 characters; phone as an Indian mobile `^[6-9]\d{9}$` (optional).
- **Events:** date not in the past when created; guest count 1–100 000; budget 0–1 000 000 000 (₹100 crore); city required.
- **Packages:** price ≥ 0; guest range consistent; up to 30 inclusions.
- **Uploads:** JPEG/PNG/WebP only (checked by file signature, not just extension); max 5 MB; image dimensions checked.
- **RSVP:** attendee count 1–20 (or the guest's allowed plus-ones).

---

## 4. REST API design

**Base path:** `/api`. JSON in and out.

**Authentication:** `Authorization: Bearer <JWT>`. The token carries claims `sub` (user id), `email`, `role` and `name`.

**Documentation:** Swagger UI at `http://localhost:8080/swagger-ui.html` and the OpenAPI JSON at `/v3/api-docs`.

### 4.1 Response format
Success:
```json
{ "success": true, "data": { }, "message": "optional", "timestamp": "2026-12-19T10:00:00Z" }
```
Error (same envelope, correct HTTP status):
```json
{ "success": false,
  "error": { "status": 422, "code": "VALIDATION_FAILED", "message": "Please correct the highlighted fields.",
             "fieldErrors": [ { "field": "email", "message": "must be a well-formed email address" } ] },
  "path": "/api/auth/register/customer", "timestamp": "2026-12-19T10:00:00Z" }
```
Paged lists return `data: { items, page, size, totalItems, totalPages }`.

Status codes:
- `200` OK, `201` created;
- `400` malformed request, `401` not logged in, `403` not allowed, `404` not found;
- `409` conflict (duplicate email, booking clash, stale version);
- `422` validation failed;
- `429` rate limit (AI, RSVP);
- `503` optional service unavailable (AI).

### 4.2 Endpoints
"Role" = who may call it. "Owner/member" checks happen in the service layer.

**Auth and users**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| POST | `/api/auth/register/customer` | public | Create customer account + profile, returns JWT | 1 |
| POST | `/api/auth/register/vendor` | public | Create vendor account + business profile (status PENDING) | 1 |
| POST | `/api/auth/login` | public | Email + password → JWT | 1 |
| GET | `/api/auth/me` | any logged in | Current user, role, profile summary | 1 |
| PUT | `/api/users/me` | any logged in | Update name, phone, city, language | 1 |
| PUT | `/api/users/me/password` | any logged in | Change password (current password required) | 1 |
| GET/POST/DELETE | `/api/users/me/favourites[/{vendorId}]` | CUSTOMER | Favourite vendors | 2 |

**Catalogue**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| GET | `/api/categories/events` | public | Event categories grouped by type | 1 |
| GET | `/api/categories/events/{code}` | public | One event type with suggested services and budget shares | 1 |
| GET | `/api/categories/vendors` | public | Vendor service categories | 1 |
| GET | `/api/public/stats` | public | Real counts (categories, approved vendors, packages) for the homepage | 1 |

**Vendors, services and packages**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| GET | `/api/vendors` | public | Search: `q, city, category, eventType, minPrice, maxPrice, minRating, guests, date, sort, page, size` | 1 basic / 2 full |
| GET | `/api/vendors/featured` | public | Featured approved vendors | 1 |
| GET | `/api/vendors/{slug}` | public | Vendor profile with services, packages, media, review summary | 2 |
| GET | `/api/vendors/{id}/reviews` | public | Paged reviews (verified flag shown) | 2 |
| GET | `/api/vendors/{id}/availability?from&to` | public | Busy dates and slots | 3 |
| GET | `/api/vendors/map?bbox=` | public | Vendors inside a map area | 8 |
| GET/PUT | `/api/vendors/me` | VENDOR | Own business profile | 5 |
| POST/DELETE | `/api/vendors/me/media[/{id}]` | VENDOR | Upload/remove photos (multipart) | 5 |
| GET/POST/DELETE | `/api/vendors/me/availability[/{id}]` | VENDOR | Block or unblock dates and slots | 3 |
| GET | `/api/vendors/me/stats` | VENDOR | Enquiries, conversion, earnings, rating trend | 5 |
| GET | `/api/services?vendorId=` | public | Services of a vendor | 2 |
| POST/PUT/DELETE | `/api/services[/{id}]` | VENDOR | Manage own services | 5 |
| GET | `/api/packages/budget-friendly` | public | Lowest-priced approved packages (homepage) | 1 |
| GET | `/api/packages/{id}` | public | Package detail | 2 |
| GET | `/api/packages/compare?ids=1,2,3` | public | Side-by-side comparison (max 3) | 2 |
| POST/PUT/DELETE | `/api/packages[/{id}]` | VENDOR | Manage own packages | 5 |

**Events and collaboration**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| GET | `/api/events` | CUSTOMER | Events I own or am a member of | 3 |
| POST | `/api/events` | CUSTOMER | Create event (creates OWNER membership) | 3 |
| GET/PUT/DELETE | `/api/events/{id}` | member / editor / owner | Read, update, delete | 3 |
| GET | `/api/events/{id}/overview` | member | Dashboard summary (bookings, budget, tasks, RSVPs) | 3–4 |
| GET/POST/PUT/DELETE | `/api/events/{id}/schedule[/{itemId}]` | member / editor | Event-day timeline | 4 |
| GET | `/api/events/{id}/calendar.ics` | member | Export dates and tasks as `.ics` | 4 |
| GET/POST/PUT/DELETE | `/api/events/{id}/members[/{memberId}]` | owner | Invite collaborators, change roles | 8 |
| POST | `/api/events/members/accept?token=` | logged in | Accept a collaboration invite | 8 |
| GET/POST/DELETE | `/api/events/{id}/shortlist[/{itemId}]` | member / editor | Shared shortlist | 8 |
| POST | `/api/events/{id}/shortlist/{itemId}/vote` | member | Vote on an option | 8 |

**Bookings, quotations and payments**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| POST | `/api/bookings` | CUSTOMER | Create a booking request or quotation enquiry for an event and a vendor/package | 3 |
| GET | `/api/bookings` | CUSTOMER / VENDOR | My bookings (customer) or received bookings (vendor), filter by status | 3 |
| GET | `/api/bookings/{id}` | participant | Detail with quotations, payments, timeline | 3 |
| POST | `/api/bookings/{id}/accept` | VENDOR | Accept at package price → ACCEPTED | 3 |
| POST | `/api/bookings/{id}/reject` | VENDOR | Reject with reason → REJECTED | 3 |
| POST | `/api/bookings/{id}/confirm` | VENDOR | Confirm the slot → CONFIRMED (conflict-checked) | 3 |
| POST | `/api/bookings/{id}/cancel` | participant | Cancel with reason → CANCELLED | 3 |
| POST | `/api/bookings/{id}/complete` | VENDOR | Mark done after the service date → COMPLETED | 3 |
| GET | `/api/bookings/{id}/history` | participant | Status audit trail | 3 |
| POST | `/api/bookings/{id}/quotations` | VENDOR | Send a quotation (a new version supersedes the old one) | 3 |
| GET | `/api/bookings/{id}/quotations` | participant | All quotation versions | 3 |
| POST | `/api/quotations/{id}/accept` | CUSTOMER | Accept → booking ACCEPTED | 3 |
| POST | `/api/quotations/{id}/decline` | CUSTOMER | Decline (`requestRevision=true` → booking back to REQUESTED, else REJECTED) | 3 |
| GET/POST | `/api/bookings/{id}/payments` | participant | Payment ledger; record a simulated payment or refund | 3 |

**Messaging and notifications**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| GET/POST | `/api/messages?bookingId=` | participant | Booking conversation | 5 |
| POST | `/api/messages/{id}/read` | participant | Mark read | 5 |
| GET | `/api/notifications` | logged in | Paged notifications | 3 |
| GET | `/api/notifications/unread-count` | logged in | Badge count | 3 |
| POST | `/api/notifications/{id}/read`, `/api/notifications/read-all` | logged in | Mark read | 3 |

**Planning tools**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| POST | `/api/budgets/estimate` | public | Calculator without saving: category, city, guests, budget, duration, services | 4 |
| GET/PUT | `/api/budgets/event/{eventId}` | member / editor | Event budget and allocations | 4 |
| GET | `/api/budgets/event/{eventId}/summary` | member | Planned vs actual, paid vs pending, cost per guest, alerts | 4 |
| GET | `/api/budgets/event/{eventId}/alternatives?categoryId=` | member | Lower-cost real packages | 4 |
| GET | `/api/budgets/event/{eventId}/export?format=csv\|pdf` | member | Budget report | 4 |
| GET/POST/PUT/DELETE | `/api/expenses[/{id}]?eventId=` | member / editor | Expenses | 4 |
| GET/POST/PUT/DELETE | `/api/tasks[/{id}]?eventId=` | member / editor | Tasks | 4 |
| POST | `/api/tasks/generate?eventId=` | editor | Create checklist from templates | 4 |
| GET/POST/PUT/DELETE | `/api/guests[/{id}]?eventId=` | member / editor | Guest list | 4 |
| GET | `/api/guests/summary?eventId=` | member | Invited / confirmed / declined / awaiting | 4 |
| GET | `/api/invitations/templates` | public | Invitation templates | 4 |
| GET/POST/PUT | `/api/invitations[/{id}]?eventId=` | member / editor | Invitation builder | 4 |
| GET | `/api/invitations/public/{slug}` | public | Public invitation page data | 4 |
| POST | `/api/invitations/public/{slug}/rsvp` | public (rate-limited) | Submit RSVP | 4 |
| GET | `/api/invitations/{id}/rsvps` | member | RSVP list | 4 |

**Reviews**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| POST | `/api/reviews` | CUSTOMER | Review a COMPLETED booking (verified) | 5 |
| POST | `/api/reviews/{id}/reply` | VENDOR | Reply to a review | 5 |
| POST | `/api/reviews/{id}/report` | logged in | Report a review to admins | 7 |

**AI assistant**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| GET | `/api/ai/status` | logged in | Whether AI is configured or available, and remaining daily quota | 6 |
| POST | `/api/ai/chat` | CUSTOMER | Free-text question (optionally about an event) | 6 |
| POST | `/api/ai/actions/{action}` | CUSTOMER | `plan-event`, `create-budget`, `find-vendors`, `suggest-themes`, `create-checklist`, `explain-budget` → validated JSON | 6 |
| GET | `/api/ai/conversations[/{id}]` | CUSTOMER | Chat history | 6 |

**Admin and complaints**

| Method | Path | Role | Purpose | Phase |
|---|---|---|---|---|
| GET | `/api/admin/overview` | ADMIN | Platform metrics | 7 |
| GET/PATCH | `/api/admin/customers[/{id}/status]` | ADMIN | List, suspend, reactivate | 7 |
| GET | `/api/admin/vendors?status=` | ADMIN | Vendor list and verification queue | 7 |
| POST | `/api/admin/vendors/{id}/approve\|reject\|suspend\|reinstate` | ADMIN | Vendor verification actions | 7 |
| GET/POST/PUT/DELETE | `/api/admin/categories/...` | ADMIN | Manage event and vendor categories | 7 |
| GET | `/api/admin/bookings`, `/api/admin/payments` | ADMIN | Monitoring | 7 |
| GET/PATCH | `/api/admin/reviews[/{id}/status]` | ADMIN | Review moderation | 7 |
| POST | `/api/complaints` | CUSTOMER / VENDOR | Raise a complaint | 7 |
| GET/PATCH | `/api/admin/complaints[/{id}]` | ADMIN | Handle complaints | 7 |
| GET | `/api/admin/reports/{type}` | ADMIN | Bookings, revenue, categories, cities | 7 |
| GET/PUT | `/api/admin/settings` | ADMIN | Platform settings | 7 |
| GET | `/api/admin/activity-logs` | ADMIN | Audit log | 7 |

**Operations:** `GET /actuator/health` (public) and `GET /swagger-ui.html` (development).

---

## 5. Core booking workflow

### 5.1 The 15 MVP steps

| Step | Who | What happens | Stored in |
|---|---|---|---|
| 1 | Customer | Registers and logs in | `users`, `customer_profiles` |
| 2–3 | Customer | Creates an event with type, date, city, guest count, budget | `events`, `event_members` (OWNER) |
| 4–5 | Customer | Searches vendors, opens a profile and its packages | read from `vendor_profiles`, `services`, `service_packages` |
| 6 | Customer | Compares up to 3 packages | read only (`/api/packages/compare`) |
| 7 | Customer | Sends a booking request or a quotation enquiry | `bookings` (REQUESTED), `booking_status_history`, `notifications` |
| 8 | Vendor | Sees the request in their dashboard | `bookings` |
| 9 | Vendor | Accepts at package price, rejects, or sends a quotation | `bookings`, `quotations` |
| 10–11 | Customer | Reviews and accepts the quotation | `quotations` (ACCEPTED), `bookings` (ACCEPTED, `agreed_amount`) |
| 12 | Vendor | Confirms the slot once the advance rule is met | `bookings` (CONFIRMED) |
| 13–14 | Both | See the booking in their dashboards | `bookings` |
| 15 | Both | Record and track payments | `payments`, `bookings.payment_status` |

### 5.2 Booking status lifecycle

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : customer sends request
  REQUESTED --> QUOTATION_SENT : vendor sends quotation
  REQUESTED --> ACCEPTED : vendor accepts package price
  REQUESTED --> REJECTED : vendor rejects
  REQUESTED --> CANCELLED : customer withdraws
  QUOTATION_SENT --> ACCEPTED : customer accepts quotation
  QUOTATION_SENT --> REQUESTED : customer asks for a revision
  QUOTATION_SENT --> REJECTED : customer declines
  QUOTATION_SENT --> CANCELLED : customer withdraws
  ACCEPTED --> CONFIRMED : vendor confirms slot
  ACCEPTED --> CANCELLED : either party
  CONFIRMED --> COMPLETED : vendor marks complete (after service date)
  CONFIRMED --> CANCELLED : either party (policy applies)
  COMPLETED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

**Rules:**
- **Transitions:** the allowed transitions live in one Java `enum` (`BookingStatus.canTransitionTo`), and every other transition is refused with `409 INVALID_STATUS_TRANSITION`. COMPLETED, REJECTED and CANCELLED are terminal.
- **Revised quotations:** a vendor may send a new quotation while the booking is in QUOTATION_SENT. The new version is SENT and the previous one becomes SUPERSEDED. Only the latest SENT quotation can be accepted, and only before `valid_until`.
- **Advance rule:** CONFIRMED needs `paid ≥ advance_amount` when an advance is required; otherwise the vendor can confirm directly.
- **Completion:** COMPLETED is only allowed on or after the service date, and only a COMPLETED booking can get a *verified* review.
- **Audit and notifications:** every transition writes a `booking_status_history` row and notifies the other party.

### 5.3 Payment status (computed in Java from the payment ledger)

| Status | Condition |
|---|---|
| NOT_REQUIRED | No agreed amount yet, or the agreed amount is 0 |
| PENDING | Agreed amount > 0 and nothing paid |
| PARTIALLY_PAID | Something paid, but below the advance (or below the total when no advance is set), or above the advance but below the total |
| ADVANCE_PAID | Paid exactly the required advance, and the advance is below the total |
| FULLY_PAID | Net paid ≥ agreed amount |
| REFUNDED | Booking cancelled and refunds brought the net paid amount back to 0 |

Payments are **simulated ledger entries**: cash, UPI or bank transfer recorded by vendor or customer, or a simulated "online" payment. Razorpay test mode can be added later behind a feature flag.

### 5.4 Conflict prevention and concurrency
1. **Vendor blocks:** `vendor_availability` rows mark dates or slots as unavailable, and requests for blocked slots are refused.
2. **Application check:** when accepting or confirming, a `@Transactional` service method:
   - locks the vendor row (`SELECT … FOR UPDATE`), so confirmations for one vendor run one at a time;
   - checks for an overlapping CONFIRMED booking or block, and returns `409 BOOKING_CONFLICT` if it finds one.
3. **Database guarantee:** the `EXCLUDE USING gist` constraint on `bookings` (section 3.3) refuses an overlapping CONFIRMED row even if two requests slip past step 2.
4. **Optimistic locking:** `@Version` on `bookings` and `quotations`. Two people acting on the same booking at the same moment → one succeeds, the other gets `409 STALE_UPDATE` and reloads.
5. **Tests:** an integration test fires two parallel confirmations for overlapping slots and asserts that exactly one succeeds.

---

## 6. UI page list

| Area | Page | Route | Phase |
|---|---|---|---|
| **Public** | Homepage: navbar, hero, event search, categories, trending, featured vendors, budget packages, how it works, AI intro, testimonials, FAQ, footer | `/` | 1 |
| | Login | `/login` | 1 |
| | Register (customer / vendor tabs) | `/register` | 1 |
| | Vendor results (basic in P1, full filters and map in P2/P8) | `/vendors` | 1–2 |
| | Vendor profile: gallery, packages, reviews, location | `/vendors/:slug` | 2 |
| | Compare packages (up to 3) | `/compare` | 2 |
| | Event type guide (suggested services, typical budget split) | `/explore/:code` | 2 |
| | Public budget calculator | `/budget-calculator` | 4 |
| | Invitation + RSVP (no login) | `/i/:slug` | 4 |
| | Not found, terms, privacy | `/**`, `/terms`, `/privacy` | 1 / 9 |
| **Customer** `/app` | Dashboard: events, bookings, spend, pending actions | `/app` | 1 (shell) / 3–4 |
| | My events, create/edit event | `/app/events`, `/app/events/new` | 3 |
| | Event workspace: overview, shortlist, bookings, budget, expenses, checklist, calendar, guests, invitations, team | `/app/events/:id/...` | 3–8 |
| | Bookings list and booking detail (quotations, payments, messages, timeline) | `/app/bookings[/:id]` | 3 |
| | Favourites | `/app/favourites` | 2 |
| | Notifications | `/app/notifications` | 3 |
| | AI assistant | `/app/assistant` | 6 |
| | Profile and settings | `/app/profile` | 1 |
| **Vendor** `/vendor` | Dashboard: enquiries, upcoming, earnings, rating | `/vendor` | 1 (shell) / 5 |
| | Business profile, media and portfolio | `/vendor/profile` | 5 |
| | Services and packages | `/vendor/packages` | 5 |
| | Availability calendar | `/vendor/availability` | 3 (basic) / 5 |
| | Enquiries and bookings, booking detail with quotation builder | `/vendor/bookings[/:id]` | 3 (basic) / 5 |
| | Messages, payments and earnings, reviews | `/vendor/messages`, `/vendor/earnings`, `/vendor/reviews` | 5 |
| | Pending verification notice | shown while status is PENDING | 1 |
| **Admin** `/admin` | Overview | `/admin` | 1 (shell) / 7 |
| | Customers, vendors and verification queue, vendor review | `/admin/customers`, `/admin/vendors[/:id]` | 7 |
| | Categories, services, bookings, payments, reviews, complaints | `/admin/...` | 7 |
| | Reports and analytics, settings, activity log | `/admin/reports`, `/admin/settings`, `/admin/logs` | 7 |

---

## 7. External services and their free-tier limits
All of these are **optional**. With none of them configured, Eventora still runs, and only the matching feature shows a clear "not configured" state.

| Service | Used for | Free-tier limits and conditions | How Eventora handles it |
|---|---|---|---|
| **Gemini API** (Google AI Studio free tier) | AI assistant (Phase 6) | Per-model limits on requests per minute and per day, plus tokens per minute. Google changes these, so don't assume fixed numbers. On the free tier, prompts may be used to improve Google products. Not available in every region. | Key only in the backend `.env`. A per-user daily cap and a global limiter. Responses cached. No personal guest data sent. A clear fallback message, and the rest of the app keeps working. |
| **OpenStreetMap tiles** | Map display (Phase 8) | Tile Usage Policy: attribution required, no bulk or offline downloads, no heavy traffic. Fine for development and demos; production should use a tile provider or self-hosted tiles. | Attribution shown, tile URL configurable, maps lazy-loaded only on map views. |
| **Nominatim** (OSM geocoding) | City/address → coordinates (Phase 8) | Max 1 request/second, no autocomplete-as-you-type, must cache results, must identify the app (User-Agent). | Geocode on the server only when a vendor saves an address; coordinates stored in the DB. |
| **Gmail SMTP** | Optional email notifications | Needs a Google account with 2-Step Verification and an App Password. Personal accounts have daily sending limits (around 500 recipients/day) and are not for bulk mail. | Off by default (`EVENTORA_MAIL=off`; `smtp` turns it on, see [EMAIL.md](EMAIL.md)). In-app notifications always work. |
| **WhatsApp `wa.me` links** | Share invitations (Phase 4) | Free, but only opens WhatsApp with prefilled text. The user sends it; no delivery tracking. | No WhatsApp Business API used. |
| **Razorpay test mode** | Optional realistic payment demo | Free sign-up, test keys only, no real money. | Not required; the simulated ledger is the default. |
| **Unsplash / Pexels** | Event photography | Free licences, no attribution required. You may not sell unaltered copies or imply endorsement by the people shown. | Images downloaded, optimised to WebP and stored locally. Credits in `frontend/public/images/CREDITS.md`. |
| **GitHub + GitHub Actions** | Code hosting, CI | Public repositories: standard Actions runners are free. Private ones get a monthly free-minute quota. | The repo is public, so secrets never enter Git (`.env` is gitignored). |
| **Docker Desktop** | *Not required* | Free for personal, education and small-business use. Larger companies need a paid plan. | Optional `docker-compose.yml` for people who already use Docker. Native PostgreSQL is the documented default. |
| **Free hosting** (e.g. Render, Neon) | Possible deployment (Phase 9) | Free tiers sleep, expire or have tight limits. | Documented as optional; no deployment needed to use the project. |

---

## 8. Phased implementation checklist
The detailed, ticked checklist lives in [PROGRESS.md](PROGRESS.md). Each phase ends with:
- tests passing;
- a manual workflow check;
- a PDF phase report (kept locally in `docs/reports/`);
- a push to GitHub.

| Phase | Goal | Done when |
|---|---|---|
| **0 – Architecture and setup** | This plan, monorepo, backend + frontend skeletons, PostgreSQL, CI | Both apps start, the backend connects to PostgreSQL, CI passes |
| **1 – Foundation, login, homepage** | Design system; homepage with all 12 sections backed by the API; customer/vendor registration and login with JWT and roles; role-based route guards and dashboard shells; English/Hindi switch | Register → login → role dashboard works; homepage is responsive on mobile, tablet and desktop; auth and role tests pass |
| **2 – Vendor marketplace** | Search and filters, vendor profile, packages, compare 3, favourites, DEMO vendors | A customer can find, compare and favourite vendors from DB data |
| **3 – Core booking workflow** | Events, booking requests, quotations, state machine, conflicts, simulated payments, notifications, basic vendor inbox | All 15 MVP steps work end to end; transition, conflict and concurrency tests pass |
| **4 – Planning tools** | Budget calculator (Java), expenses and charts, export, checklist, calendar + `.ics`, guests, invitations, RSVP, WhatsApp share | Budget and RSVP tests pass; RSVP counts feed the budget |
| **5 – Vendor dashboard** | Profile, media upload, services and packages, availability, booking management, messaging, earnings, verified reviews | A vendor can run their business from the dashboard |
| **6 – AI assistant** | Gemini via the backend, structured JSON, quick actions, DB-grounded vendor suggestions, limits, cache, fallback | Works with a key; the app works fully without one |
| **7 – Admin dashboard** | Users, vendor verification, categories, bookings, payments, reviews, complaints, reports, settings, audit log | An admin can moderate the whole platform |
| **8 – Advanced polish** | Full Hindi, collaboration and voting, maps, PWA, dark mode, animation and performance pass | Lighthouse checks pass; collaboration permission tests pass |
| **9 – Testing and deployment prep** | Full test suite, browser tests, security review, mobile/desktop checks, final docs | Every workflow verified; README complete; known limitations listed |
