# Testing Eventora

Eventora has three kinds of automated tests, and all of them run for free on your own machine and in GitHub Actions:

| Kind | Tool | Where | What it checks |
|---|---|---|---|
| Backend tests | JUnit 5, MockMvc, embedded PostgreSQL 17 | `backend/src/test` | The API, its rules and its database queries |
| Frontend unit tests | Vitest (Angular's unit-test builder) | `frontend/src/**/*.spec.ts` | Components, pages, helpers and both translation files |
| Browser tests | Playwright | `e2e/` | Whole workflows in a real browser, on desktop and phone sizes |

None of them needs Docker, a paid service or an API key.

## Backend tests

```bash
cd backend
./mvnw verify          # Windows PowerShell: .\mvnw verify
```

The tests start a temporary PostgreSQL 17 inside the JVM (zonky embedded PostgreSQL), run the Flyway migrations and throw the database away afterwards. A local database is never touched.

Some tests send requests at the same moment, to check that limits and once-only rules hold when people act at once: votes and the shortlist, the checklist's 300 tasks and its suggested plan (`ChecklistConcurrencyTest`), and events and saved vendors per account (`EventCapIntegrationTest`, `FavouriteCapIntegrationTest`).

The AI tests never call Google. `AiModelIntegrationTest` starts a stub Gemini server on this machine that answers well, badly, late, too much or with Google's errors, and checks what is counted, what pauses the model and what is sent. `AiSanitizerTest` checks that email addresses, phone numbers in many shapes and links are taken out on both sides.

## Frontend unit tests and build

```bash
cd frontend
npm ci
npm test -- --watch=false     # all unit tests, once
npm run build                 # production build; fails if a bundle goes over its budget
```

To run one file while working on it:

```bash
npx ng test --watch=false --include=src/app/features/planning/planning-pending.spec.ts
```

The unit tests answer the page's HTTP calls themselves (`HttpTestingController`), so no backend is needed. Shared test data and helpers are in `src/testing/` and in the `*-testing.ts` files next to the features.

**A note on slow machines.** Vitest starts several worker processes at once. On a machine that is short of memory, a worker can time out before it starts ("Failed to start forks worker"), or the first test in a file can go past the 5-second limit. Neither is a test failure: run the named files again on their own with `--include`.

## Browser tests (Playwright)

The browser tests use the real production build of the frontend against the real backend, the way a user would see it. They live in their own folder, `e2e/`, with their own `package.json`, so the frontend's dependencies stay unchanged.

### What they cover

| File | Workflows |
|---|---|
| `home.spec.ts` | The home page and its sections, with demo data marked; searching from the hero; switching to Hindi and to dark mode, both kept after a reload; the 404 page |
| `auth.spec.ts` | Registering, signing out and in; a wrong password; form errors before anything is sent; an email already registered; being sent to sign in and back; a `returnUrl` to another site being ignored; each role landing on its own dashboard and being kept out of the others; changing the password, which signs out another device and keeps this one signed in; the API refusing a forged token |
| `marketplace.spec.ts` | Filtering vendors by service and city, with the filters in the address; a search with no results; a vendor profile with packages and busy days, marked as demo data; signing in to book; favourites saved in the account; comparing packages, kept after a reload |
| `booking-flow.spec.ts` | A customer plans an event and asks for a quotation, the vendor sends one, the customer accepts, the vendor confirms, the customer records the advance (simulated, no money moves), the vendor confirms it arrived, and they message each other. Two requests for the same evening: the server confirms only one, and a third customer sees the slot as taken. A customer can't open another customer's booking |
| `planning-tools.spec.ts` | A customer sets a budget with an expense and downloads it as CSV, adds the suggested tasks and ticks one (still ticked after a reload), downloads the event's calendar file (a real .ics with the event in it), and adds a guest; the guest opens their private link in a separate browser with no account and replies, their "Add to calendar" file holds only the event (none of the host's tasks or bookings), and the host sees the reply. The budget and guest pages on a phone |
| `invitation.spec.ts` | The organiser picks a style for the invitation and writes it (heading, hosts, message, venue, dress code); it shows in the preview, is saved and is still there after a reload. A guest opening their private link sees the same card, and the food question is left out when the organiser turned it off. Both pages on a phone |
| `planning-together.spec.ts` | An organiser invites a friend on the Team tab and copies the private link, shown once. The friend opens it in a separate browser, joins and likes an option the organiser added to the shortlist, and both see the votes after a reload. The organiser records the friend as the person who paid an expense, and is notified that they joined. The Team page on a phone |
| `vendor-studio.spec.ts` | A new vendor saves a tagline, adds a service with a package (its price shows as the starting price), uploads a photo that becomes the cover and is served back, and blocks a day on the calendar; each is checked again after a reload. The earnings and reviews pages open with real (empty) numbers, not a "waiting for the server" panel. Writing a review needs a completed booking, so that part is covered by the backend tests |
| `maps.spec.ts` | The results map: nothing is fetched from the map servers until the visitor chooses "Show map", each city is a pin that works from the keyboard and filters the results by its city, picking the city again shows them all, the choice is remembered after a reload, and maps can be turned off. A vendor's page lists where they work as text and shows the same places on the map. Map pictures are answered by the test with a blank image, so OpenStreetMap is never called |
| `assistant.spec.ts` | The AI assistant with the model off (the tests start the backend with `EVENTORA_AI_DAILY_LIMIT=0`, so Google is never called): the page says AI is off and which tools still work, "Make a checklist" gives a built-in answer that is added to the event's checklist once, the chat is found again after a reload and deleted. The page on a phone |
| `admin-tools.spec.ts` | An admin approves a new vendor into the marketplace and later suspends it; suspends an account, which can't sign in until it is reactivated; takes and resolves a customer's complaint, whose answer the customer then reads; saves a setting and puts it back; and every admin page, reviews included, shows this server's data. The complaint form on a phone. Review moderation needs a completed booking, so the backend tests cover it |
| `accessibility.spec.ts` | axe checks against WCAG 2.1 A and AA on the home, vendor list, vendor profile, sign-in, register, compare, 404 and customer dashboard pages, in light and dark mode. A serious or critical finding fails the test |

Every test also fails if the page logs a JavaScript error or the server answers with a 5xx error (`tests/support/fixtures.ts`). Tests find buttons and headings by the words a user reads, taken from the app's own translation files (`tests/support/i18n.ts`), so a wording change doesn't break them.

Each test creates its own customer account with a unique email, so tests don't depend on each other or on the order they run in. The demo vendor and admin accounts are used as they are. Dates are picked far ahead and at random, so a backend that is kept running between runs doesn't run into old bookings.

### Desktop and phone

There are two Playwright projects:

- **desktop**: Chromium at 1280×800. It runs every test except the ones tagged `@mobile-only`.
- **mobile**: Chromium as a Pixel 7 (412 px wide, touch). It runs the tests tagged `@mobile` or `@mobile-only`, and those also check that nothing overflows the screen sideways.

### Running them

You need Java 21 and Node.js 24, as for the rest of the project.

```bash
cd frontend && npm ci && cd ..      # once: the build needs the frontend's packages
cd e2e
npm ci                              # once
npx playwright install chromium     # once; or use an installed browser, see below
npm test                            # both projects
npm run test:desktop                # desktop only
npm run test:mobile                 # phone only
npm run report                      # open the last HTML report
```

`npm test` starts what it needs and stops it again afterwards:

1. **The backend**, with `./mvnw spring-boot:test-run` on port 8091. This is the same zero-setup mode as in the README: a temporary embedded PostgreSQL with the demo data, thrown away at the end. Your development database and a backend you already run on port 8080 are not touched.
2. **The frontend**: `e2e/serve.mjs` builds the frontend (`npm run build`) and serves the build on port 4300, passing `/api` to the backend, as a deployment would. It has no dependencies and listens on `127.0.0.1` only.

When either is already running on its port, it is reused, which makes repeated local runs much faster.

| Variable | Default | Meaning |
|---|---|---|
| `E2E_CHANNEL` | not set (Playwright's Chromium) | `msedge` or `chrome` to use a browser that is already installed, with no download |
| `E2E_SKIP_BUILD` | not set | `1` to serve the existing build in `frontend/dist` instead of building again |
| `E2E_WEB_PORT` | `4300` | Port for the served frontend |
| `E2E_API_PORT` | `8091` | Port for the test backend |
| `E2E_WORKERS` | `1` | Tests run one at a time by default, which is gentle on small machines |
| `MAVEN_OPTS` | `-Xmx384m` | Memory for Maven while it starts the backend |

For example, on Windows with Edge and an existing build:

```powershell
cd e2e
$env:E2E_CHANNEL = 'msedge'; $env:E2E_SKIP_BUILD = '1'; npm test
```

When a test fails, Playwright keeps a trace, a screenshot and the HTML report in `e2e/test-results/` and `e2e/playwright-report/` (both git-ignored). `npx playwright show-trace <trace.zip>` replays the failure step by step.

**On a machine short of memory**, the browser can refuse to load a page with `net::ERR_INSUFFICIENT_RESOURCES`. That isn't an app error: close other programs and run the test again.

### What they don't cover

- They run against the **committed backend**, where every page now has its server part. The "waiting for its server part" notices are covered by the frontend unit tests only.
- Only Chromium is tested automatically. Firefox and Safari were not checked by these tests.
- Answers from the AI model itself aren't part of the browser tests: they need a Gemini key, and are covered by the backend tests against a stub Gemini server (`AiModelIntegrationTest`). Vendor pins from an address aren't either: the tests run with address lookup off, as demo vendors have no address. They are covered by the backend tests against a stub Nominatim server (`NominatimGeocoderTest`).
- axe finds only some accessibility problems, such as contrast, missing names and labels, and page structure. Using the pages with a keyboard or a screen reader still needs a person.

## Continuous integration

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs on every push to `main` and on every pull request, on free GitHub-hosted runners, with no secrets:

1. **Backend**: `./mvnw verify`.
2. **Frontend**: `npm ci`, the production build and the unit tests.
3. **Browser tests**, once both pass: it builds the frontend, compiles the backend, installs Chromium and runs both Playwright projects. On a failure, the report and traces are uploaded as the `playwright-report` artifact for 7 days.

   A failing browser test fails the run, like the other jobs. The first full run, on 2026-12-23, passed 46 of the 50 tests; after the fixes, all 50 pass.
4. **Docker image**: it builds the one-container image from the `Dockerfile`, runs it with 512 MB of memory next to a throwaway PostgreSQL, and checks it from outside with [deploy/smoke-test.sh](../deploy/smoke-test.sh) (headers, caching, the API's rules). See [DEPLOYMENT.md](DEPLOYMENT.md#the-smoke-test).

In CI, a failed browser test is retried once and `test.only` is not allowed.

## Manual checks

Each phase also ends with a check by hand in a real browser against the running app, recorded in [PROGRESS.md](PROGRESS.md). Those checks covered what automated tests judge less well. Examples are widths from 360 to 1440 px with and without reduced motion, every page in Hindi (52 pages, as a visitor, customer, vendor and admin), section links at four widths, and the installable app offline and after an update.
