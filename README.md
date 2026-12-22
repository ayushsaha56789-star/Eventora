# Eventora

Eventora is an all-in-one event planning and booking platform. Customers plan events (birthdays, weddings, college fests, pujas, office parties and more), find vendors, compare them and book them. Vendors manage their services, packages, availability and bookings. Admins verify vendors and moderate the platform.

> **Status:** under active development, phase by phase. See [docs/PROGRESS.md](docs/PROGRESS.md) for what works today and what is still to come. Features from later phases are shown as "coming soon" in the UI rather than faked.

Everything runs locally for free. No paid service, subscription or API key is needed. External services (Gemini AI, email) are optional, and the app keeps working without them.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Angular 22, TypeScript, Tailwind CSS v4, SCSS, Lucide icons, GSAP, ngx-translate (English + Hindi) |
| Backend | Java 21, Spring Boot 4.2, Spring Security 7 with JWT, Spring Data JPA (Hibernate 7), Flyway |
| Database | PostgreSQL 17 |
| Tests | JUnit 5 + MockMvc with embedded PostgreSQL (no Docker needed); Vitest for the frontend |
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
| Vendor (approved) | `vendor@eventora.test` | `Demo@12345` |
| More vendors | `vendor2@eventora.test` … `vendor12@eventora.test` (`vendor12` is pending verification) | `Demo@12345` |

Demo data is never loaded in the `prod` profile.

## Tests

```bash
cd backend && ./mvnw verify                      # unit + integration tests on embedded PostgreSQL 17
cd frontend && npm test -- --watch=false         # Vitest unit tests
cd frontend && npm run build                     # production build
```

## Project layout

```
backend/     Spring Boot API: auth, users, catalogue, vendors, home feed, admin; Flyway migrations
frontend/    Angular app: homepage, auth pages, role dashboards
docs/        Architecture, database, API, booking workflow, UI pages, project plan, progress
docker-compose.yml   optional PostgreSQL container
.env.example         every setting, with safe defaults; copy it to .env
```

Key documents:

- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md): requirements, architecture and the phase plan
- [docs/PROGRESS.md](docs/PROGRESS.md): development progress checklist
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): components, security and external services with their free-tier limits
- [docs/DATABASE.md](docs/DATABASE.md): entities and relationships
- [docs/API.md](docs/API.md): REST endpoints
- [docs/BOOKING_WORKFLOW.md](docs/BOOKING_WORKFLOW.md): booking and payment statuses and their allowed transitions
- [docs/UI_PAGES.md](docs/UI_PAGES.md): page list

## Configuration

All settings live in `.env` (see [.env.example](.env.example)) or in environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | `jdbc:postgresql://localhost:5432/eventora`, `eventora`, `eventora` | Database connection |
| `SPRING_PROFILES_ACTIVE` | `dev` | `dev` (demo data, generated JWT key allowed) or `prod` |
| `EVENTORA_JWT_SECRET` | empty | HS256 signing key, at least 32 bytes. **Required** in `prod` |
| `EVENTORA_JWT_EXPIRY` | `8h` | Login lifetime |
| `EVENTORA_CORS_ORIGINS` | `http://localhost:4200` | Allowed frontend origins (comma-separated) |
| `EVENTORA_DEMO_DATA` | `true` in `dev` | Load the demo accounts and fictional vendors |
| `GEMINI_API_KEY` | empty | Optional, Phase 6. The AI assistant is disabled without it |

## Security notes

- Passwords are stored only as bcrypt hashes.
- Secrets and API keys stay on the server, in `.env` or environment variables. The Gemini key is never sent to the browser.
- Logins are rate-limited: 5 failures per email and IP address in 15 minutes.
- A role change or suspension takes full effect when the user's token expires (8 hours by default). The account endpoints re-check suspension on every call.
