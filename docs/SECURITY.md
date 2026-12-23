# Security

This page covers how Eventora protects accounts and data, what the Phase 9 security review checked, and what is still open. To deploy the app safely, also read [DEPLOYMENT.md](DEPLOYMENT.md).

## Reporting a problem

Please don't put exploit details in a public issue. Use GitHub's private vulnerability reporting on this repository: **Security** tab, then **Report a vulnerability**. If that button isn't there, open an issue that only asks for a private way to get in touch, and leave the details out.

## How the app protects accounts and data

### Accounts and sign-in

- Passwords are stored only as BCrypt hashes. Passwords must be 8 to 72 characters (72 is BCrypt's limit), with at least one letter and one digit.
- Sign-in returns a signed JWT (HS256) that the browser sends as a bearer token. It lasts 15 minutes, and a refresh token renews it:
  - The refresh token is in a cookie that is `HttpOnly` (page scripts can't read it), `SameSite=Strict`, `Secure` outside local development, and sent only to `/api/auth`.
  - The database stores only a SHA-256 hash of each refresh token.
  - Each refresh token works once and is replaced by a new one. A replaced token used again later means someone has a copy, and that sign-in ends for everyone holding it.
  - "Keep me signed in" keeps the cookie for 30 days after the app was last used. Otherwise the cookie ends when the browser closes, and the server forgets it after 12 hours unused.
  - Renewing reads the account again: a suspended account is signed out everywhere, and a new role applies within 15 minutes.
  - Spring's CSRF protection is off, because every other endpoint reads only the bearer token. The two endpoints that read the cookie (`/api/auth/refresh` and `/api/auth/logout`) also need an `X-Requested-With` header, which another site can't add without the API's permission.
- The signing key comes from `EVENTORA_JWT_SECRET`. On a developer machine the server can make up a temporary key. The `prod` profile turns that off, so a production server won't start without a real key.
- Failed sign-ins are limited: 5 per email and client address in 15 minutes. The server takes the address from the connection itself. It reads `X-Forwarded-For` only when `SERVER_FORWARDHEADERSSTRATEGY=native` is set (the Render Blueprint sets it), and then only from a proxy on a private network, reading the list from the end. So a client can't fake its address by sending the header itself. [DEPLOYMENT.md](DEPLOYMENT.md#behind-a-proxy-the-visitors-address-and-https) has the details.

### Who can do what

Every API path has a role rule on the server. The frontend's guards only decide which pages to show; the server decides what is allowed.

| Paths | Who |
|---|---|
| `GET` categories, home, vendors, a vendor's profile and availability, package comparison | Anyone, signed in or not |
| `/api/admin/**` | Admins |
| `/api/vendors/me/**`, `/api/payments/**` | Vendors |
| Favourites, events, quotations, creating a booking | Customers |
| The rest of `/api/bookings/**` | Customers and vendors, and then only for their own bookings |
| Health and info endpoints, API docs (development only) | Anyone |

Beyond the role, the server checks that each record belongs to the person asking. A customer asking for another customer's booking gets "not found" (404), the same answer as for a booking that doesn't exist, so the answer doesn't even confirm that the booking exists. The browser tests check this.

### What the server reveals

- Error answers use the app's own format: a code, a short message and, for forms, the fields at fault. Stack traces and Spring's own error messages are turned off.
- The health endpoint says only whether the server is up.
- The `prod` profile turns off the API docs, Swagger UI and the demo data.
- Every API answer has `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Cache-Control: no-store`, plus an `X-Request-Id` for tracing a request in the logs.
- CORS allows only the origins in `EVENTORA_CORS_ORIGINS`. When the frontend and the API are served from the same site, as in [DEPLOYMENT.md](DEPLOYMENT.md), CORS isn't involved at all.
- In the one-container image ([DEPLOYMENT.md](DEPLOYMENT.md#the-one-container-image)) the backend serves the app's pages too. They get a Content Security Policy, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`, and HSTS over HTTPS. Only `GET` and `HEAD` requests outside the API and the other server paths are served this way. Tests check that every endpoint is under a server path, so the API's own rules still apply to all of them, and that nothing outside the app's folder can be read.
- Compression (`prod` only) is for the app's own files: HTML, CSS, JavaScript and SVG. API answers aren't compressed, because compressing a token next to text someone else chose can leak the token through the size of the answer (the BREACH attack).

### Bookings

- Two customers can't both book the same vendor for the same slot. The server confirms one and refuses the other, and the browser tests check this.
- No money moves through Eventora. No card or bank details are asked for, stored or sent anywhere, and the app says so wherever a payment step appears.
- Paying by UPI ([BOOKING_WORKFLOW.md](BOOKING_WORKFLOW.md#paying-by-upi)) only hands the customer's own UPI app the vendor's UPI ID, the amount and the booking reference; the customer approves the payment there with their own PIN. A vendor's UPI ID goes only to the customers of their bookings while a payment can be recorded, never to the public profile. Demo vendors can't have one, because anyone can sign in to them: the API refuses it and a database `CHECK` backs that up. The pay link is built from the server's values with the name and note URL-encoded, so a business name can't add or change fields in the link (a unit test checks). The panel asks the customer to check that the name their UPI app shows is the vendor's.
- Eventora can't check that a UPI payment happened. A payment the customer records counts only once the vendor confirms it.

### In the browser

- The app never builds HTML from text. It has no `innerHTML`, `bypassSecurityTrust…`, `eval` or `new Function`, and Angular escapes everything it displays. The only HTML from a string is the fixed OpenStreetMap credit that the map shows, which comes from the app's own code, not from a user.
- Links that a vendor typed (website, Instagram) are shown only if they are `http(s)` addresses. The studio profile form accepts only `https`. Every link that opens a new tab has `rel="noopener noreferrer"`, and links to vendor websites also have `nofollow`.
- There are no API keys in the frontend. The optional AI assistant calls the backend, and only the backend holds the Gemini key.
- After sign-in the app returns you only to a page on the same site. A `returnUrl` that points to another site is ignored, and the browser tests check this.
- The guest reply page and the team invite page have a private link in their address. Both ask search engines not to index them and send no referrer to other sites.
- What the app keeps in the browser's `localStorage`: the sign-in session (`ev.session`), the theme and light/dark choice (`ev.theme`, `ev.mode`), the language (`ev.lang`), the vendors picked for comparison (`ev.compare`) and whether maps may load (`ev.maps`). Signing out removes the session.
- Maps are off until someone presses "Show map", which says that their internet address will go to OpenStreetMap. Until then nothing is loaded from OpenStreetMap.

## The Phase 9 review

The review was done on 2026-12-23 against the code on GitHub at that date.

| Check | Result |
|---|---|
| `npm audit` in `frontend/` (all packages, and production packages only) and in `e2e/` | 0 known vulnerabilities |
| Frontend code scanned for unsafe HTML, `eval`, plain `http://` addresses and links without `rel` | None found |
| The whole git history scanned for keys, tokens and private keys | None found. The only password is `eventora` in `.env.example`, the documented default for a local database |
| Tracked environment files | Only `.env.example`. `.env` is git-ignored |
| Server settings: role rules, error details, health details, production profile, response headers | As described above |
| The Content Security Policy in DEPLOYMENT.md, in Edge, against the production build | No violations on 7 pages, light and dark, English and Hindi |
| Browser tests for the protections above: a forged token, another customer's booking, a `returnUrl` to another site, and one booking per slot | Pass (see [TESTING.md](TESTING.md)) |

The review did not cover:

- the backend's Maven dependencies (GitHub's free Dependabot alerts can watch these);
- the server parts of Phases 4 to 8, which aren't merged yet and will be reviewed when they are.

## Open items

- **The Content Security Policy depends on how the app is served.** The one-container image sends it, with the hashes of the page's three small inline scripts worked out when the server starts. It was checked in Edge on 13 pages with the map shown. When a separate web server serves the frontend ([Your own server](DEPLOYMENT.md#your-own-server)), set the policy there: [DEPLOYMENT.md](DEPLOYMENT.md#4-security-headers) has it, and `node scripts/csp-hashes.mjs` in `frontend/` prints the hashes for the current build.
- **The access token is kept in `localStorage`.** That keeps every API call free of CSRF problems. The cost is that a script running on the site could read the access token and use it until it expires (15 minutes). The refresh token is in an `HttpOnly` cookie that scripts can't read. The app gives scripts no way in (no unsafe HTML, no third-party scripts), and a Content Security Policy is the second line of defence.
- **The sign-in limit behind a reverse proxy.** With `SERVER_FORWARDHEADERSSTRATEGY=native`, the server trusts `X-Forwarded-For` from a proxy on a private network, and counts each visitor separately (tested locally, including a visitor who sends a made-up address). Whether Render's proxy connects from such an address isn't documented, so it is only known after the first deploy: the smoke test's HSTS line shows it. If the proxy isn't trusted, every request seems to come from the proxy, failed attempts by different people count together, and someone who knows an account's email can keep that account from signing in for up to 15 minutes. See [DEPLOYMENT.md](DEPLOYMENT.md#behind-a-proxy-the-visitors-address-and-https).
- **Email addresses aren't confirmed.** Registering doesn't check that the address belongs to the person. With notification emails on (`EVENTORA_MAIL=smtp`), an account registered with someone else's address would email them that account's notifications until they turn the emails off with the link in each email. Address confirmation is a possible follow-up; [EMAIL.md](EMAIL.md#limits) has the details. Emails are plain text, their subject is kept to one line so user text can't add headers, and links in them point only to the app.
- **A vendor's UPI ID is as safe as the vendor's password.** Someone who signs in as the vendor could change it, and customers would then pay them. Changing it doesn't ask for the password again or tell the vendor; both are possible follow-ups.
- **HTTPS** is the job of the web server or host in front of the app. The app itself serves plain HTTP. In the one-container image it sends HSTS when it can tell the visit was over HTTPS (see the item above).
- **The default database password** (`eventora`) is only for a local database. Use a long random password anywhere else.
- **Map tiles.** OpenStreetMap's own tile servers are meant for light use, with the credit shown. A busy production site should use its own tile server or a tile provider.
