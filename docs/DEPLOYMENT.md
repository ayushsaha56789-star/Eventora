# Deploying Eventora

Eventora is built to run on your own machine, and nothing in this project has to be deployed to be used. This guide is for anyone who wants to put it online.

**This project runs online on Render's and Neon's free plans.** There are two ways to deploy it:

- **[One container](#the-one-container-image)**, built from the `Dockerfile`. The backend serves the app too. The image is built and checked on every push to GitHub (CI) and was tried on a Windows machine with Docker Desktop. The [free hosting steps](#free-hosting-render-and-neon-optional) (Render and Neon) use it, and the smoke test passes on the live site (1 January 2027).
- **[Your own server](#your-own-server)**, with a web server such as nginx in front. Not tried on a real server.

Read [SECURITY.md](SECURITY.md) alongside this guide.

## What a deployment looks like

```
One container (the Dockerfile, and the free hosting below):

                 https://eventora.onrender.com
browser ───────▶ the host's proxy (HTTPS) ──▶ Spring Boot ──┬── /api/*   the API ──▶ PostgreSQL 17
                                                            └── the rest: the built app

Your own server:

                 https://events.example.org
browser ───────▶ web server (HTTPS) ──┬── /api/*  ──▶ Spring Boot backend (127.0.0.1:8080) ──▶ PostgreSQL 17
                                      └── the rest ─▶ the built frontend (static files)
```

- **One site serves both.** The frontend calls the API at `/api` on its own site, so it needs no setting for the API's address, and CORS isn't involved. Staying signed in depends on this: the refresh cookie is `SameSite=Strict` and goes only to `/api/auth` on the same site.
- **HTTPS is required.** The installable app's service worker works only over HTTPS (or on `localhost`), and sign-in tokens must not travel in the clear. Free hosts such as Render give every site HTTPS.

## The one-container image

The `Dockerfile` builds everything in three steps: the Angular app (Node.js 24), the Spring Boot jar (Java 21), and a small image that runs them (Java 21 runtime on Alpine Linux, as a user without root rights). The image holds no secrets and no demo data. The database and the signing key come from the host's settings.

When `EVENTORA_WEB_DIR` names the folder with the built app (the image sets it), the backend serves the app itself ([FrontendConfig.java](../backend/src/main/java/com/eventora/config/FrontendConfig.java)):

- **`/api/...` is the API**, with its usual rules. So are `/actuator/...` and the other server paths. Everything else is the app.
- **A path with no file**, such as `/vendors/marigold`, gets `index.html`, so opening an app page directly or reloading it works. A missing `.js`, `.css` or other file is a 404, not the app.
- **Caching.** Files with a content hash in their name (`main-…js`, `chunk-…js`, `styles-…css`, and the fonts in `media/`) are kept by browsers for a year. Everything else (`index.html`, `ngsw.json`, the translations, the images) is checked again on each visit, so people get a new version at once.
- **Security headers on the app's pages**: a Content-Security-Policy, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`, plus `Strict-Transport-Security` when the visit is over HTTPS. The policy is the one in [Security headers](#4-security-headers). The server works out the hashes of the inline scripts from `index.html` when it starts, so there is nothing to update by hand after a build.
- **Compression** (`prod` only) for the app's own files: HTML, CSS, JavaScript, SVG. API answers aren't compressed, because compressing a secret such as a token next to text someone else chose can leak it through the size (the BREACH attack).

Without `EVENTORA_WEB_DIR`, none of this is switched on, and the backend is only the API, as in local development.

### Settings for a small machine

Free hosts give little memory and CPU (Render: 512 MB and a tenth of a CPU). The image:

- starts Java with 40% of the container's memory for the heap (about 200 MB of 512), the serial garbage collector and the quick compiler;
- limits the server to 20 request threads and 5 database connections, and handles at most 3 photo uploads at once;
- comes with a class data sharing archive: while the image is built, one trial start records the classes Spring loads, and each real start reads them ready-made. That makes starting about a third faster. The trial start needs no database, and the throwaway signing key it uses isn't kept.

The settings are environment variables you can change (`JAVA_OPTS`, `SERVER_TOMCAT_THREADS_MAX`, `SPRING_DATASOURCE_HIKARI_MAXIMUMPOOLSIZE`).

Setting `JAVA_OPTS` replaces all of the image's Java settings, so a changed value must keep `-XX:+ExitOnOutOfMemoryError` and `-Djdk.nio.maxCachedBufferSize=262144`. Without the second one, photo uploads left 40 to 60 MB of buffers behind on the request threads, and with the heap full the server came within 17 MB of the 512 MB limit.

Measured on Docker Desktop with a 512 MB limit and no swap, in the B7 check ([SECURITY.md](SECURITY.md#memory) has every case):

| | |
|---|---|
| Memory | About 260 MB after starting. 15,600 requests from 600 new customers (sign-up, events, guests, budget, files) all answered 200 or 201 at no more than 299 MB. The worst case measured, the heap full and photo uploads at the same time, reached 436 MB, and the server never stopped: about 75 MB to spare |
| Start, one CPU | 11 to 14 seconds (18 to 20 without the archive) |
| Start, a tenth of a CPU (`--cpus=0.1`, like Render's free plan) | About 3 minutes: 165 seconds for the very first start, which also creates the tables, and 184 for a later one. At that speed the time varies by tens of seconds. Without the archive, the first start took 229 seconds |

### Try it on your own machine

You need Docker. The database here is a throwaway one that lets anyone on the Docker network in without a password, so use it only for this test.

```bash
docker build -t eventora .
docker network create eventora-try
docker run -d --name eventora-try-db --network eventora-try \
  -e POSTGRES_DB=eventora -e POSTGRES_USER=eventora -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
docker run -d --name eventora-try --network eventora-try -p 8080:8080 --memory 512m \
  -e DB_URL=jdbc:postgresql://eventora-try-db:5432/eventora -e DB_USERNAME=eventora \
  -e EVENTORA_JWT_SECRET="$(openssl rand -base64 48)" -e EVENTORA_COOKIE_SECURE=false eventora
sh deploy/smoke-test.sh http://localhost:8080
```

Then open http://localhost:8080. It starts empty: the `prod` profile never loads the demo accounts (see [First steps on the live site](#3-first-steps-on-the-live-site)). To remove everything afterwards:

```bash
docker rm -f eventora-try eventora-try-db
docker network rm eventora-try
```

### The smoke test

[deploy/smoke-test.sh](../deploy/smoke-test.sh) checks a running site from the outside, as a visitor would see it. It only reads pages and tries one wrong sign-in, so it changes nothing. It waits up to 10 minutes for a site that was asleep. It checks that:

- the server is up and its database answers;
- the home page and an app page (`/vendors`) are the app, with the security headers, and the home page isn't cached;
- the app's main script is kept for a year, and a missing file is a 404;
- the API answers, admin pages need a sign-in, the API docs are off, and a wrong sign-in is refused.

Over HTTPS it also says whether HSTS is on. A `WARN` there means the app can't tell that visitors use HTTPS (see [Behind a proxy](#behind-a-proxy-the-visitors-address-and-https)).

CI runs the same test on every push: it builds the image, starts it with a 512 MB limit next to a throwaway database, and runs the smoke test against it (the `docker` job in [ci.yml](../.github/workflows/ci.yml)).

Before this was committed, the image was also checked by hand on Docker Desktop:

- the 52 browser tests (`e2e/`) passed against it, with the demo data switched on for that run only;
- Edge showed no Content-Security-Policy violations and no errors on 13 pages, signed out and signed in, in light mode in English and dark mode in Hindi, with the map's pictures shown;
- with `SERVER_FORWARDHEADERSSTRATEGY=native`, HSTS was sent only to visits marked as HTTPS, and the sign-in limit counted the forwarded addresses separately, even when a visitor sent a made-up address of their own.

## Free hosting: Render and Neon (optional)

You don't need a host to use Eventora: the [README](../README.md) shows how to run everything locally for free. To show it to others, this setup costs nothing and needs no card for Neon:

- **[Render](https://render.com)** runs the container on its free plan, from the `render.yaml` Blueprint in this repository.
- **[Neon](https://neon.com)** keeps the database on its free plan.

Render also has free databases, but they expire after 30 days. Neon's free plan doesn't expire.

**Tried and working.** The project runs on these free plans, set up with the steps below. On 1 January 2027 the smoke test passed on the live site, HSTS included, so the app trusts Render's proxy and sees each visitor's address and HTTPS. The app reaches its Neon database, where it created its tables on the first start.

Not measured there yet: how fast the app starts on Render. Render's documentation gives the free plan's CPU as 0.1 but doesn't say whether a service may use more when the machine is idle.

### What the free plans allow

Checked on the providers' pages in December 2026. Free plans change, so look again before you rely on them.

| | Render, free web service | Neon, free plan |
|---|---|---|
| Size | 512 MB of memory, 0.1 CPU | Up to 2 CU (compute units), scaling up and down by itself |
| Idle | Sleeps after 15 minutes without visitors. The next visit wakes it, which takes up to about a minute on Render's side, plus the app's start (about 3 minutes measured with 0.1 CPU) | Sleeps after 5 minutes without queries, and wakes on the next one. This can't be turned off on the free plan |
| Each month | 750 instance hours (one service awake all month needs about 730). Builds use the workspace's build minutes: 500 a month on the Hobby workspace | 100 CU-hours of compute per project, and 5 GB of data sent out |
| Deploys | A deploy is cancelled if the health check doesn't pass within 15 minutes | |
| Storage | The container's own files are lost when it sleeps or restarts. Eventora keeps everything in the database | 1 GB per project |
| When a limit is reached | | Compute stops until the next month (or, past the data limit, the database answers with an error). Nothing is deleted, and projects don't expire |
| Also | Render may restart a free service at any time | |

Sources: [render.com/docs/free](https://render.com/docs/free), [render.com/docs/blueprint-spec](https://render.com/docs/blueprint-spec), [render.com/docs/web-services](https://render.com/docs/web-services), [render.com/docs/health-checks](https://render.com/docs/health-checks), [render.com/docs/build-pipeline](https://render.com/docs/build-pipeline), [render.com/docs/monorepo-support](https://render.com/docs/monorepo-support), [render.com/docs/environment-variables](https://render.com/docs/environment-variables), [neon.com/docs/introduction/plans](https://neon.com/docs/introduction/plans), [neon.com/pricing](https://neon.com/pricing), [neon.com/docs/extensions/pg-extensions](https://neon.com/docs/extensions/pg-extensions).

What this means for Eventora:

- **The first visit after a quiet spell is slow**, possibly 3 to 4 minutes if Render keeps the app to a tenth of a CPU: Render wakes the container, the app starts, and Neon wakes the database. Later visits are quick until it sleeps again. A visitor whose browser gives up can reload. Render's documentation doesn't say how long it holds that first request.
- **Builds.** Each deploy builds the image on Render, which uses build minutes. `render.yaml` skips the build when a push changes only the documentation, Markdown files or the browser tests.
- **Neon's 100 CU-hours** last for about 400 hours awake at the smallest size (0.25 CU). The database sleeps when the app sleeps, so a site that is visited now and then uses only a part of that. **Don't keep the site awake with an "uptime" service that visits it every few minutes**: Render's hours would just cover it, but Neon's would run out within the month, and the database would stop until the next one.
- With notification emails on, the app checks for emails to send every 30 seconds, which keeps the database awake for as long as the app is awake (up to 15 minutes after the last visit).

### 1. The database (Neon)

1. Sign up at [neon.com](https://neon.com) (with GitHub, Google or an email address). The free plan needs no card.
2. Create a project. Choose PostgreSQL 17, and the region closest to the app: **AWS Asia Pacific (Singapore)** if it's in the list, because `render.yaml` puts the app in Render's Singapore region. If you choose another region, change `region:` in `render.yaml` to the nearest of Render's regions (`oregon`, `ohio`, `virginia`, `frankfurt`, `singapore`) before step 2 below.
3. On the project's dashboard, open **Connect**. Turn **Connection pooling off**, so the host name doesn't contain `-pooler`: the app keeps its own small pool of connections, and the direct connection supports everything the database migrations use. Neon shows a connection string like this:

   ```
   postgresql://<user>:<password>@<host>/<database>?sslmode=require
   ```

   From it, write down three values for Render (and nowhere in the repository):

   | Setting | Value |
   |---|---|
   | `DB_URL` | `jdbc:postgresql://<host>/<database>?sslmode=require` |
   | `DB_USERNAME` | `<user>` |
   | `DB_PASSWORD` | `<password>` |

   `sslmode=require` encrypts the connection. It doesn't check the database's certificate; `sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory` would check it against Java's list of certificate authorities, but that hasn't been tried with Neon.

The app creates the tables itself the first time it starts. The bookings table needs the `btree_gist` extension, which Neon supports on PostgreSQL 17. It is a trusted extension, so the database's owner may add it, and the app does.

### 2. The app (Render)

1. Sign up at [render.com](https://render.com) with your GitHub account, and let Render see the Eventora repository (that repository alone is enough).
2. In the Render dashboard, choose **New → Blueprint**, and pick the repository. Render reads [render.yaml](../render.yaml): one free web service called `eventora`, built from the `Dockerfile`.
3. Render asks for the values marked `sync: false`: paste `DB_URL`, `DB_USERNAME` and `DB_PASSWORD` from Neon. Render makes `EVENTORA_JWT_SECRET` itself (a random value), and `render.yaml` sets the rest.
4. Create it (**Deploy Blueprint**). The first build takes several minutes: it installs and builds the app and the backend, as CI does. Then the app starts, which can take a few more minutes on the free plan. When it's live, Render shows the site's address, such as `https://eventora.onrender.com` (with something added to the name if `eventora` is taken).
5. Check it from your own machine (Git Bash on Windows):

   ```bash
   sh deploy/smoke-test.sh https://<the address Render shows>
   ```

   Every line should say `PASS`. A `WARN` about HSTS means the app doesn't trust Render's proxy (see [Behind a proxy](#behind-a-proxy-the-visitors-address-and-https)). The site still works; tell the maintainers, because the sign-in limit then works less well.

From then on, each push to `main` is deployed once its CI checks pass (`autoDeployTrigger: checksPass`). If pushes don't go live on their own (on this project's own service they didn't, in December 2026), check **Auto-Deploy** in the service's **Settings**, or choose **Manual Deploy → Deploy latest commit**. Settings can be changed later on the service's **Environment** page in Render; secrets belong there, never in the repository. To turn on the AI assistant's model, add `GEMINI_API_KEY` there (a free key from Google AI Studio). The assistant works without it, with built-in answers.

### 3. First steps on the live site

- **It starts empty.** The `prod` profile never loads the demo accounts or the fictional vendors, so register your own accounts.
- **Admin accounts can't be registered**, on purpose. To make your own account an admin, run this in Neon's **SQL Editor**, then sign out and in again:

  ```sql
  UPDATE users SET role = 'ADMIN' WHERE email = 'you@example.com';
  ```

- **New vendors wait for approval** before customers can find them. Signed in as the admin, approve them under **Admin → Vendors** (`/admin/vendors`).

- **Emails are off.** In-app notifications work without them. To send them, add `EVENTORA_MAIL=smtp` and the `MAIL_*` settings on Render's Environment page ([EMAIL.md](EMAIL.md)). The links in emails use the site's Render address on their own.
- **Back up the database** now and then (`pg_dump` with the Neon connection string, or Neon's own restore points).

## Your own server

The rest of this guide is for running the parts separately on a server you manage, with a web server in front. The container above can also run on your own server: then the web server only passes everything to it, and sections 3 to 5 are not needed.

### 1. Database

PostgreSQL 17, with its own login role and database:

```sql
CREATE ROLE eventora LOGIN PASSWORD '<a long random password>';
CREATE DATABASE eventora OWNER eventora;
```

The backend creates and updates the tables itself (Flyway) when it starts. Back the database up (`pg_dump`) before you deploy a new version.

### 2. Backend

Build it (Java 21):

```bash
cd backend
./mvnw -B package -DskipTests      # the tests ran in CI; this makes the jar in backend/target/
```

Run the jar with the `prod` profile and real environment variables. Without `SPRING_PROFILES_ACTIVE=prod` the jar starts in `dev`, with the demo admin whose password is in the README, so never leave it out. Keep secrets out of files that are committed. Spring reads the `SPRING_…` and `SERVER_…` settings and `EVENTORA_WEB_DIR` only from real environment variables, never from a `.env` file.

| Variable | Value |
|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` |
| `EVENTORA_JWT_SECRET` | A random key of at least 32 bytes: `openssl rand -base64 48`. The server won't start without it in `prod` |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | Your database, for example `jdbc:postgresql://db.internal:5432/eventora` |
| `EVENTORA_CORS_ORIGINS` | Your site, for example `https://events.example.org`. Only needed if a browser calls the API from another site |
| `SERVER_ADDRESS` | `127.0.0.1`, so only the web server on the same machine can reach the backend |
| `SERVER_PORT` | `8080` (the default). The container also reads `PORT`, which hosts such as Render set |
| `SERVER_FORWARDHEADERSSTRATEGY` | `native` when a proxy or web server is always in front of the backend. See [Behind a proxy](#behind-a-proxy-the-visitors-address-and-https) |
| `EVENTORA_WEB_DIR` | Optional. The folder with the built app (`frontend/dist/eventora-frontend/browser`), to have the backend serve it, as in [the container](#the-one-container-image). The server won't start if there is no `index.html` in it. Leave it empty when a web server serves the app |
| `EVENTORA_JWT_EXPIRY` | Optional. How long an access token lasts, `15m` by default. The refresh cookie renews it while the app is in use |
| `EVENTORA_COOKIE_SECURE` | Leave it unset: the refresh cookie is then HTTPS-only. `false` only to try the `prod` profile over plain HTTP on your own machine |
| `EVENTORA_SECURITY_ADDRESSLIMITS_MAXSIGNUPS`, `_MAXSIGNINS`, `_WINDOW` | Optional. Sign-ups (30) and sign-ins (100) per client address in a window (`15m`), whatever the email; then 429 with `Retry-After`. Raise them if many people sign in from one address, such as a school network. Behind a proxy, set `SERVER_FORWARDHEADERSSTRATEGY` too, or every visitor shares the proxy's address |
| `EVENTORA_MAIL`, `MAIL_*`, `EVENTORA_APP_URL` | Optional notification emails, off by default. See [EMAIL.md](EMAIL.md) |
| `EVENTORA_MEDIA_MAX_TOTAL_MB`, `EVENTORA_MEDIA_WAITING_MAX_TOTAL_MB` | Optional. All vendor photos together may take 300 MB of the database. Of that, the photos of vendors still waiting for approval may take at most 50 MB (never more than the total), so new accounts can't use up approved vendors' space. Keep the total well inside a free database's size |
| `GEMINI_API_KEY` | Optional. A free key from Google AI Studio for the AI assistant's model; without it, the quick tools give built-in answers. Keep it on the server only. `GEMINI_MODEL` is optional too. The daily limit of answers is the admin setting `ai.dailyLimit` (20 to start); `EVENTORA_AI_DAILY_LIMIT=0` keeps the model off whatever it says. The server waits for at most 3 answers at once, 20 seconds each, so the AI can't hold up the other pages |

```bash
java -Xmx512m -jar target/*.jar
```

The `prod` profile:

- never loads the demo accounts or the fictional vendors;
- turns off the API docs and Swagger UI;
- refuses to start without a JWT secret.

Run the backend under a process manager (systemd, a container, or your host's service runner) so it restarts after a crash or a reboot. `GET /actuator/health` answers `{"status":"UP"}` when the backend and its database are ready. `GET /actuator/health/liveness` answers `UP` while the backend runs, without asking the database, which suits a host's restart check.

### 3. Frontend

Build it (Node.js 24):

```bash
cd frontend
npm ci
npm run build                      # writes frontend/dist/eventora-frontend/browser/
node scripts/csp-hashes.mjs        # prints the script hashes for the Content Security Policy below
```

Copy `frontend/dist/eventora-frontend/browser/` to the web server. Its rules:

1. **`/api/`** goes to the backend.
2. **A path with no file** gets `index.html`. The app has its own addresses (`/vendors/...`, `/app/...`), and opening one directly or reloading it must work.
3. **A missing `.js`, `.css` or other file** gets a 404, not `index.html`. Otherwise a browser that still has an old version open gets a page where it expected code.
4. **Caching:**
   - Files with a content hash in their name (`main-…js`, `chunk-…js`, `styles-…css`, and the fonts in `media/`) never change, so they can be kept for a year.
   - Everything else must be checked with the server each time (`no-cache`): `index.html`, `ngsw.json`, `ngsw-worker.js`, `manifest.webmanifest`, `i18n/*.json` and the images.

     If `index.html` or `ngsw.json` is cached, people won't get the new version.

After a deploy, the service worker in each open browser finds the new version and offers to reload. People's data is never kept in it.

### 4. Security headers

The API sets its own headers (see [SECURITY.md](SECURITY.md)). The web server should add these to the frontend's files. (The container sends them itself.)

| Header | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000` |
| `Content-Security-Policy` | See below |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

A Content Security Policy that fits the app (as one line):

```
default-src 'self';
script-src 'self' <the three hashes from scripts/csp-hashes.mjs>;
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://tile.openstreetmap.org;
connect-src 'self' https://tile.openstreetmap.org;
font-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none'
```

Why it looks like this:

- **`script-src`.** `index.html` has three small inline scripts: the theme and the language are set before the first paint, and the full stylesheet is loaded without blocking the page. The hashes allow exactly those three. **Run `scripts/csp-hashes.mjs` again after every build and update the header.** The browser blocks a script whose hash is out of date. If that is the stylesheet loader, the full stylesheet never applies and the page looks broken.
- **`style-src 'unsafe-inline'`.** Angular adds each component's styles as `<style>` elements.
- **The map.** OpenStreetMap appears in `img-src` for the map pictures, and in `connect-src` because the service worker fetches them on the page's behalf. If you use another tile server, put its address in both places. Without maps, both entries can go.

This policy was checked in Edge against the production build: no violations on the home, vendor list, sign-in, register, compare, account and 404 pages, in light and dark mode, in English and Hindi. The map was not part of that check, because it needs vendor data from the backend. The container sends the same policy, and there the check covered the map too ([The smoke test](#the-smoke-test)).

### 5. An example with nginx

This is a starting point, not a tested configuration. Adjust the names, paths and certificate.

```nginx
# Long caching only for files whose name has a content hash; never for the API.
map $uri $eventora_cache {
    ~^/api/                              "";
    ~-[A-Za-z0-9_-]{8}\.(?:js|css)$      "public, max-age=31536000, immutable";
    ~^/media/                            "public, max-age=31536000, immutable";
    default                              "no-cache";
}

server {
    listen 80;
    server_name events.example.org;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name events.example.org;
    ssl_certificate     /etc/letsencrypt/live/events.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/events.example.org/privkey.pem;

    root /srv/eventora/browser;

    add_header Cache-Control $eventora_cache always;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'sha256-…' 'sha256-…' 'sha256-…'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://tile.openstreetmap.org; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

    location ^~ /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # A file that doesn't exist is a 404, not the app.
    location ~* \.(?:js|css|json|webmanifest|ico|png|jpg|jpeg|webp|svg|woff2|mp4|webm)$ {
        try_files $uri =404;
    }

    # Every other address belongs to the app.
    location / {
        try_files $uri /index.html;
    }
}
```

nginx ignores `add_header` lines from the `server` block in any `location` that has its own `add_header`. Keep all of them in the `server` block, as here.

## Behind a proxy: the visitor's address and HTTPS

On a host such as Render, or behind nginx, the backend's connections come from the proxy, not from the visitor. The proxy says who the visitor is and whether they used HTTPS in two headers, `X-Forwarded-For` and `X-Forwarded-Proto`. The backend reads them only when `SERVER_FORWARDHEADERSSTRATEGY=native` is set (`render.yaml` sets it), and even then only from a proxy on a private network: an address starting with `10.`, `172.16.` to `172.31.`, `192.168.`, `100.64.` to `100.127.`, `169.254.` or `127.`, or a local IPv6 address.

With it, and a proxy the backend trusts:

- **The sign-in limit** (5 failed sign-ins per email and address in 15 minutes) counts each visitor's address separately. A visitor can't fake their address by sending their own `X-Forwarded-For`: the proxy adds the address it sees at the end, and the backend reads the list from the end, skipping only trusted proxies.
- **HSTS** is sent, because the backend knows the visit was over HTTPS.

Without it, or when the proxy's address isn't a private one, everything still works, with two costs:

- Every request seems to come from the proxy, so failed sign-ins by different people count together. Someone who knows an account's email can keep that account from signing in for up to 15 minutes.
- HSTS isn't sent (the smoke test warns).

Set `SERVER_FORWARDHEADERSSTRATEGY=native` only when a proxy is always in front. If other machines on the same private network could reach the backend directly, they could send any address they like.

Render's documentation doesn't say from which addresses its proxy connects, so whether this works there is only known after the first deploy: the smoke test's HSTS line shows it.

With nginx on the same machine, it connects from `127.0.0.1` and is trusted. nginx can also slow down guessing from one address before requests reach the backend:

```nginx
# In the http block:
limit_req_zone $binary_remote_addr zone=eventora_login:10m rate=10r/m;

# In the server block:
location = /api/auth/login {
    limit_req zone=eventora_login burst=5 nodelay;
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## Checklist

- [ ] HTTPS works, and plain HTTP redirects to it.
- [ ] `SPRING_PROFILES_ACTIVE=prod` and a random `EVENTORA_JWT_SECRET` are set; the database password is long and random.
- [ ] The backend can be reached only through the proxy or web server (on your own server: it listens on `127.0.0.1` or a private network only).
- [ ] `sh deploy/smoke-test.sh https://<your site>` passes, with no warning about HSTS.
- [ ] Signed in with "Keep me signed in", closing and reopening the browser keeps you signed in. The `ev_refresh` cookie is `HttpOnly` and `Secure`.
- [ ] The browser console shows no Content Security Policy errors, and the pages are fully styled.
- [ ] Demo accounts don't exist (`prod` never loads them).
- [ ] The database is backed up.
