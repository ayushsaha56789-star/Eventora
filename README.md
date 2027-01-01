# Eventora

Eventora is an all-in-one event planning and booking platform. Customers plan events (birthdays, weddings, college fests, pujas, office parties and more), find vendors, compare them and book them. Vendors manage their services, packages, availability and bookings. Admins verify vendors and moderate the platform.

> **Status:** every phase is done, frontend and backend, so every page works against the server. Phase 9, the final checks in [docs/BACKEND_PLAN.md](docs/BACKEND_PLAN.md), added the demo data, browser tests against the real server, changing the password, a security review with its fixes ([docs/SECURITY.md](docs/SECURITY.md)), a dependency audit and a check that the server fits in 512 MB. 555 backend tests, 1,147 frontend unit tests and 66 browser tests pass. Every page has the new look, made with free fonts and icons only; its rules are in [docs/DESIGN.md](docs/DESIGN.md) and what changed is in [docs/PROGRESS.md](docs/PROGRESS.md#the-new-look). It runs online on Render's and Neon's free plans ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). Details are in [docs/PROGRESS.md](docs/PROGRESS.md) and its [known limitations](docs/PROGRESS.md#known-limitations-current).

**Works today, end to end:**
- signing up and in as a customer, vendor or admin;
- the home page;
- the vendor marketplace with search and filters, vendor profiles with packages and busy days, and maps of the cities a vendor works in, with vendor pins from their address when the optional lookup is on ([docs/MAPS.md](docs/MAPS.md));
- favourites and package comparison;
- planning events, with the planning tools: a budget with expenses and a CSV export, a checklist with suggested tasks, a guest list, an invitation, and RSVP links that guests answer without an account, plus calendar files;
- planning an event together: the organiser invites friends or family by a private link as editors or viewers, everyone votes on a shared shortlist of vendors and packages, and each expense can record who paid;
- the booking workflow: a quotation request, the vendor's quote, acceptance, confirmation, and a recorded advance. Payments are records: the customer can pay a vendor by UPI link or QR code, straight to the vendor's bank, and Eventora never handles the money;
- messages between customer and vendor, and in-app notifications;
- the vendor studio: the business profile, photos (kept in the database, without their location data), services and packages, a calendar to block days off with private notes, earnings worked out on the server, and verified reviews with public replies. Only a customer whose booking is completed can review;
- the vendor's bookings inbox;
- the admin tools: users, vendor verification, categories, bookings and payments (read only), review moderation, complaints, reports, platform settings and the activity log. Customers and vendors can raise a complaint, optionally about one of their bookings;
- the AI assistant: a plan, a budget split, vendor picks, themes and a checklist for an event, which work without AI from Eventora's own data, plus free chat in English or Hindi with an optional free Gemini key;
- English and Hindi, light and dark themes, and an installable app.

Everything runs locally for free. No paid service, subscription or API key is needed. External services (Gemini AI, email) are optional, and the app keeps working without them.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Angular 22, TypeScript, Tailwind CSS v4, SCSS, Lucide icons, ngx-translate (English + Hindi) |
| Backend | Java 21, Spring Boot 4.2, Spring Security 7 with JWT, Spring Data JPA (Hibernate 7), Flyway |
| Database | PostgreSQL 17 |
| Tests | JUnit 5 + MockMvc with embedded PostgreSQL (no Docker needed); Vitest for the frontend; Playwright for browser tests |
| CI | GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) |

## Run it locally

You need **Java 21** and **Node.js 24** (with npm). Maven is not needed, because the wrapper `./mvnw` downloads it.

### 1. Backend

**Option A: zero setup (embedded database).** This is the quickest way to try the app. It starts a temporary PostgreSQL inside the JVM, creates the schema and loads the demo data. The data is thrown away when you stop it.

```bash
cd backend
./mvnw spring-boot:test-run        # Windows PowerShell: .\mvnw spring-boot:test-run
```

**Option B: your own PostgreSQL 17 (data is kept).**

1. Create a login role and a database, for example in `psql` as the `postgres` superuser:
   ```sql
   CREATE ROLE eventora LOGIN PASSWORD 'choose-a-password';
   CREATE DATABASE eventora OWNER eventora;
   ```
2. Copy `.env.example` to `.env` in the project root and set `DB_PASSWORD` to the password you chose. `.env` is git-ignored; never commit it.
3. Start the backend:
   ```bash
   cd backend
   ./mvnw spring-boot:run
   ```
   Flyway creates all tables on the first start.

**Option C: PostgreSQL in Docker (optional).** Run `docker compose up -d db`. It listens on host port **5433** so it does not clash with a local install. In `.env`, set `DB_URL=jdbc:postgresql://localhost:5433/eventora`, then start the backend as in option B.

When the backend is up:

- API: <http://localhost:8080/api/home>
- API docs (Swagger UI): <http://localhost:8080/swagger-ui.html>
- Health: <http://localhost:8080/actuator/health>

In the default `dev` profile, the backend loads demo data and, if `EVENTORA_JWT_SECRET` is empty, generates a temporary signing key. Logins then last only until the next restart. Set your own secret in `.env` (`openssl rand -base64 48`) to keep logins across restarts.

### 2. Frontend

```bash
cd frontend
npm install
npm start          # http://localhost:4200, with /api proxied to http://localhost:8080
```

Eventora is an installable web app (PWA). Production builds (`npm run build`) include a service worker that keeps the app's own files for offline use, never your data, and offers updates after a deploy. `npm start` runs without it, so changes always show at once. The service worker needs HTTPS or `localhost`.

### Demo accounts (DEMO DATA)

With demo data enabled (the default in `dev`), these accounts exist. They are all marked as demo, and all their vendors, packages and prices are **fictional samples**. They are not real businesses, quotes or reviews.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@eventora.test` | `Demo@12345` |
| Customer | `customer@eventora.test` | `Demo@12345` |
| Co-planner (a customer on the demo event's team, as an editor) | `coplanner@eventora.test` | `Demo@12345` |
| Vendor (approved) | `vendor@eventora.test` | `Demo@12345` |
| More vendors | `vendor2@eventora.test` … `vendor12@eventora.test` (`vendor12` is pending verification) | `Demo@12345` |

The demo customer's event, "Ananya's birthday party (demo)", comes with three bookings at different stages (a new request, a quotation and a confirmed booking with a sample advance), a budget with expenses and who paid them, a checklist with some tasks done, a saved invitation, guests with a few replies, and a shortlist that the customer and the co-planner have voted on. The guests have no phone numbers or emails.

Demo data is never loaded in the `prod` profile.

## Tests

```bash
cd backend && ./mvnw verify                      # unit + integration tests on embedded PostgreSQL 17
cd frontend && npm test -- --watch=false         # Vitest unit tests
cd frontend && npm run build                     # production build
cd e2e && npm ci && npm test                     # browser tests (Playwright), desktop and phone sizes
```

The browser tests start their own backend (embedded database, demo data) and serve the production build, so nothing else needs to be running. [docs/TESTING.md](docs/TESTING.md) explains what each kind of test covers, how to use an installed Edge or Chrome instead of downloading a browser, and how CI runs them.

## Project layout

```
backend/     Spring Boot API: auth, users, catalogue, vendors, home feed, events, bookings,
             quotations, payments (records only), messages, notifications, planning tools
             (budget, checklist, guests, invitations, RSVP, calendar files); Flyway migrations
frontend/    Angular app: the public site, the customer's planning space, the vendor studio and
             the admin area, in English and Hindi
e2e/         Playwright browser tests, with their own package.json
docs/        Architecture, database, API, booking workflow, UI pages, project plan, progress,
             testing, security and deployment
deploy/      a smoke test for a running site
docker-compose.yml   optional PostgreSQL container
Dockerfile           optional: the whole app in one container (the backend also serves the frontend)
render.yaml          optional: free hosting on Render, with the database on Neon
.env.example         every setting, with safe defaults; copy it to .env
```

Key documents:

- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md): requirements, architecture and the phase plan
- [docs/PROGRESS.md](docs/PROGRESS.md): development progress checklist
- [docs/BACKEND_PLAN.md](docs/BACKEND_PLAN.md): the backend phases B0 to B7 (all done), with each phase's endpoints, tables, rules and tests
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): components, security and external services with their free-tier limits
- [docs/DATABASE.md](docs/DATABASE.md): entities and relationships
- [docs/API.md](docs/API.md): REST endpoints
- [docs/BOOKING_WORKFLOW.md](docs/BOOKING_WORKFLOW.md): booking and payment statuses and their allowed transitions
- [docs/UI_PAGES.md](docs/UI_PAGES.md): page list
- [docs/MAPS.md](docs/MAPS.md): the maps, and the optional lookup of vendor locations with OpenStreetMap Nominatim
- [docs/TESTING.md](docs/TESTING.md): the backend, unit and browser tests, and CI
- [docs/SECURITY.md](docs/SECURITY.md): how accounts and data are protected, the security review, and how to report a problem
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): putting it online: the one-container image, optional free hosting on Render and Neon, or your own server with its settings, web server rules and security headers

## Configuration

All settings live in `.env` (see [.env.example](.env.example)) or in environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | `jdbc:postgresql://localhost:5432/eventora`, `eventora`, `eventora` | Database connection |
| `SPRING_PROFILES_ACTIVE` | `dev` | `dev` (demo data, generated JWT key allowed) or `prod` |
| `EVENTORA_JWT_SECRET` | empty | HS256 signing key, at least 32 bytes. **Required** in `prod` |
| `EVENTORA_JWT_EXPIRY` | `15m` | How long an access token lasts. The refresh cookie renews it while the app is in use |
| `EVENTORA_COOKIE_SECURE` | `true` (`false` in `dev`) | Send the refresh cookie over HTTPS only. Set `false` only for plain-HTTP runs |
| `EVENTORA_CORS_ORIGINS` | `http://localhost:4200` | Allowed frontend origins (comma-separated) |
| `EVENTORA_DEMO_DATA` | `true` in `dev` | Load the demo accounts and fictional vendors |
| `GEMINI_API_KEY` | empty | Optional. A free key from Google AI Studio turns on the AI assistant's model. Without it, the quick tools give built-in answers and free chat is off |
| `GEMINI_MODEL` | `gemini-flash-latest` | Optional. The Gemini model the assistant uses |
| `EVENTORA_AI_DAILY_LIMIT` | `20` | `0` keeps the AI model off. The number of model answers per customer per day (India time) is the admin setting `ai.dailyLimit` (20 to start) |
| `EVENTORA_MAIL` | `off` (`log` in `dev`) | Optional notification emails: `off`, `log` or `smtp`. With `smtp`, also `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` and `EVENTORA_APP_URL`. See [docs/EMAIL.md](docs/EMAIL.md) |
| `EVENTORA_GEOCODING_ENABLED` | `false` | Optional vendor pins on the maps: looks up approved vendors' addresses with OpenStreetMap Nominatim, one a second at most. Set `EVENTORA_GEOCODING_USER_AGENT` to name your installation. See [docs/MAPS.md](docs/MAPS.md) |
| `EVENTORA_WEB_DIR` | empty | A folder with the built frontend, for the backend to serve it too. The Docker image sets it. Environment variable only, not read from `.env`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#the-one-container-image) |
| `SERVER_FORWARDHEADERSSTRATEGY` | empty | `native` behind a proxy on a private network (Render, nginx), so the sign-in limit and HSTS see the visitor's address and HTTPS. Environment variable only, not read from `.env`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#behind-a-proxy-the-visitors-address-and-https) |

## Security notes

- Passwords are stored only as bcrypt hashes.
- Secrets and API keys stay on the server, in `.env` or environment variables. The Gemini key is never sent to the browser.
- Logins are rate-limited: 5 failures per email and IP address in 15 minutes.
- "Keep me signed in" keeps a sign-in for 30 days after the app was last used; otherwise it ends when the browser closes. The refresh token is in an `HttpOnly` cookie, and the database stores only its hash.
- A role change or suspension applies from the next request, because every signed-in request reads the account again. A suspended account gets `403 ACCOUNT_SUSPENDED`, and a token with an old role gets `401 TOKEN_INVALID`.
- Changing the password (Account, then Security) needs the current password. Other devices are signed out at once, because their access tokens are refused from then on, and this device stays signed in.

More in [docs/SECURITY.md](docs/SECURITY.md). Please report security problems privately, as described there, not in a public issue.

## Deploying

Nothing has to be deployed to use Eventora. The project itself runs on Render's and Neon's free plans. To put your own copy online, follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md):

- **One container**: `docker build -t eventora .` makes an image in which the backend serves the frontend too, with the security headers. CI builds it and checks it with [deploy/smoke-test.sh](deploy/smoke-test.sh) on every push.
- **Free hosting, optional**: [render.yaml](render.yaml) runs that container on Render's free plan, with the database on Neon's free plan. The project itself runs this way, and the smoke test passes on it. It needs your own accounts, and the free plans sleep when nobody visits, so the first visit after a while takes a few minutes.
- **Your own server**: the `prod` profile with a real signing key, one site serving the frontend with `/api` passed to the backend, HTTPS, and the security headers.
