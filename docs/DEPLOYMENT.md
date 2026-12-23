# Deploying Eventora

Eventora is built to run on your own machine, and nothing in this project has to be deployed to be used. This guide is for anyone who wants to put it on a server. **This project is not deployed anywhere**, and nothing here has been tried on a particular host.

Read [SECURITY.md](SECURITY.md) alongside this guide.

## What a deployment looks like

```
                 https://events.example.org
browser ───────▶ web server (HTTPS) ──┬── /api/*  ──▶ Spring Boot backend (127.0.0.1:8080) ──▶ PostgreSQL 17
                                      └── the rest ─▶ the built frontend (static files)
```

- **One site serves both.** The frontend calls the API at `/api` on its own site, so it needs no setting for the API's address. The web server passes `/api/` to the backend and serves the built frontend for everything else. CORS isn't involved. Staying signed in depends on this: the refresh cookie is `SameSite=Strict` and goes only to `/api/auth` on the same site.
- **HTTPS is required.** The installable app's service worker works only over HTTPS (or on `localhost`), and sign-in tokens must not travel in the clear.

## 1. Database

PostgreSQL 17, with its own login role and database:

```sql
CREATE ROLE eventora LOGIN PASSWORD '<a long random password>';
CREATE DATABASE eventora OWNER eventora;
```

The backend creates and updates the tables itself (Flyway) when it starts. Back the database up (`pg_dump`) before you deploy a new version.

## 2. Backend

Build it (Java 21):

```bash
cd backend
./mvnw -B package -DskipTests      # the tests ran in CI; this makes the jar in backend/target/
```

Run the jar with the `prod` profile and real environment variables. Keep secrets out of files that are committed.

| Variable | Value |
|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod`. It must be a real environment variable: Spring doesn't read this one from `.env` |
| `EVENTORA_JWT_SECRET` | A random key of at least 32 bytes: `openssl rand -base64 48`. The server won't start without it in `prod` |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | Your database, for example `jdbc:postgresql://db.internal:5432/eventora` |
| `EVENTORA_CORS_ORIGINS` | Your site, for example `https://events.example.org`. Only needed if a browser calls the API from another site |
| `SERVER_ADDRESS` | `127.0.0.1`, so only the web server on the same machine can reach the backend |
| `SERVER_PORT` | `8080` (the default) |
| `EVENTORA_JWT_EXPIRY` | Optional. How long an access token lasts, `15m` by default. The refresh cookie renews it while the app is in use |
| `EVENTORA_COOKIE_SECURE` | Leave it unset: the refresh cookie is then HTTPS-only. `false` only to try the `prod` profile over plain HTTP on your own machine |
| `GEMINI_API_KEY` | Optional. For the AI assistant, once its server part (Phase 6) is merged. Keep it on the server only |

```bash
java -Xmx512m -jar target/*.jar
```

The `prod` profile:

- never loads the demo accounts or the fictional vendors;
- turns off the API docs and Swagger UI;
- refuses to start without a JWT secret.

Run the backend under a process manager (systemd, a container, or your host's service runner) so it restarts after a crash or a reboot. `GET /actuator/health` answers `{"status":"UP"}` when it is ready, which suits a health check.

## 3. Frontend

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

## 4. Security headers

The API sets its own headers (see [SECURITY.md](SECURITY.md)). The web server should add these to the frontend's files:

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

This policy was checked in Edge against the production build: no violations on the home, vendor list, sign-in, register, compare, account and 404 pages, in light and dark mode, in English and Hindi. The map was not part of that check, because it needs vendor data from the backend.

## 5. An example with nginx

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

## The sign-in limit behind a proxy

The backend limits failed sign-ins per email and per client address, and takes the address from the connection itself. Behind a web server or a host's load balancer, every request seems to come from the proxy. So failed attempts by different people count together, and someone who knows an account's email can keep that account from signing in for up to 15 minutes.

Until the backend can trust `X-Forwarded-For` from a known proxy (a follow-up), the proxy can at least slow down guessing from one address:

```nginx
# In the http block:
limit_req_zone $binary_remote_addr zone=eventora_login:10m rate=10r/m;

# In the server block:
location = /api/auth/login {
    limit_req zone=eventora_login burst=5 nodelay;
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
}
```

This doesn't prevent the lockout described above.

## Free hosting (optional)

You don't need a host to use Eventora: the [README](../README.md) shows how to run everything locally for free. To show it to others, a free setup needs three parts:

- a host that runs a Java 21 app;
- a hosted PostgreSQL 17;
- a site that serves the static frontend and passes `/api/` to the backend. Or one host can do all of this.

Providers such as Render (apps) and Neon (PostgreSQL) have had free tiers. Free tiers change often, and their usual limits matter for this app:

- Apps sleep when idle and take a while to wake up.
- Databases are small, or are removed after a period without use.
- Memory is tight: give Java `-Xmx` to stay inside it.

Check a provider's current terms before relying on it, keep `SPRING_PROFILES_ACTIVE=prod`, and set the secrets in the provider's settings, never in the repository. Free hosts sit behind their own proxy, so the sign-in limit note above applies.

## Checklist

- [ ] HTTPS works, and plain HTTP redirects to it.
- [ ] `SPRING_PROFILES_ACTIVE=prod` and a random `EVENTORA_JWT_SECRET` are set; the database password is long and random.
- [ ] The backend listens on `127.0.0.1` or a private network only.
- [ ] On the server, `curl http://127.0.0.1:8080/actuator/health` answers `{"status":"UP"}`, and `/v3/api-docs` doesn't return the API description.
- [ ] Opening `/vendors` directly and reloading `/app` both show the app.
- [ ] Signed in with "Keep me signed in", closing and reopening the browser keeps you signed in. The `ev_refresh` cookie is `HttpOnly` and `Secure`.
- [ ] `index.html` and `ngsw.json` are sent with `Cache-Control: no-cache`.
- [ ] The CSP hashes match this build: the browser console shows no Content Security Policy errors, and the pages are fully styled.
- [ ] Demo accounts don't exist (`prod` never loads them).
- [ ] The database is backed up.
