# Security

This page covers how Eventora protects accounts and data, what the security reviews checked, and what is still open. To deploy the app safely, also read [DEPLOYMENT.md](DEPLOYMENT.md).

## Reporting a problem

Please don't put exploit details in a public issue. Use GitHub's private vulnerability reporting on this repository: **Security** tab, then **Report a vulnerability**. If that button isn't there, open an issue that only asks for a private way to get in touch, and leave the details out.

## How the app protects accounts and data

### Accounts and sign-in

- Passwords are stored only as BCrypt hashes. A password needs 8 to 72 characters, with at least one letter and one digit, and must fit in 72 bytes, BCrypt's limit. Most characters take one byte, but a Hindi letter takes three and an emoji four, so a Hindi password can have up to 24 letters.
- Sign-in returns a signed JWT (HS256) that the browser sends as a bearer token. It lasts 15 minutes, and a refresh token renews it:
  - The server accepts a token only if it is signed with the server's key, names Eventora as its issuer, has an expiry time that hasn't passed, a numeric user id and a known role.
  - The refresh token is in a cookie that is `HttpOnly` (page scripts can't read it), `SameSite=Strict`, `Secure` outside local development, and sent only to `/api/auth`.
  - The database stores only a SHA-256 hash of each refresh token.
  - Each refresh token works once and is replaced by a new one. A replaced token used again later means someone has a copy, and that sign-in ends for everyone holding it.
  - "Keep me signed in" keeps the cookie for 30 days after the app was last used. Otherwise the cookie ends when the browser closes, and the server forgets it after 12 hours unused.
  - Every request with an access token reads the account again. A suspended account gets `403 ACCOUNT_SUSPENDED` wherever sign-in is needed, and the app signs it out; public pages answer it as they would a visitor. A deleted account, a role the account no longer has, or a token issued before the last password change gets `401 TOKEN_INVALID`, so the app renews the token or signs out, and a new role applies at once. Renewing reads the account too.
  - A suspended vendor is hidden like one not yet approved: its profile, packages, search, the home page, favourites, comparisons and new requests. Shortlists show it as not available.
  - Changing the password needs the current one and ends every sign-in of the account at once: access tokens handed out before it get `401 TOKEN_INVALID`, apart from the one the change returns. Wrong current passwords count like failed sign-ins, per account.
  - Spring's CSRF protection is off, because every other endpoint reads only the bearer token. The two endpoints that read the cookie (`/api/auth/refresh` and `/api/auth/logout`) also need an `X-Requested-With` header, which another site can't add without the API's permission.
- The signing key comes from `EVENTORA_JWT_SECRET`. On a developer machine the server can make up a temporary key. The `prod` profile turns that off, so a production server won't start without a real key.
- Sign-ups and sign-ins are limited per client address, and failed sign-ins per email and address (see [Limits](#limits)). The server takes the address from the connection itself. It reads `X-Forwarded-For` only when `SERVER_FORWARDHEADERSSTRATEGY=native` is set (the Render Blueprint sets it), and then only from a proxy on a private network, reading the list from the end. So a client can't fake its address by sending the header itself. [DEPLOYMENT.md](DEPLOYMENT.md#behind-a-proxy-the-visitors-address-and-https) has the details.

### Who can do what

Every API path has a role rule on the server. The frontend's guards only decide which pages to show; the server decides what is allowed.

| Paths | Who |
|---|---|
| `GET` categories, home, vendors, a vendor's profile, availability, reviews and photos, package comparison | Anyone, signed in or not |
| A guest's RSVP page, reply and calendar file (`/api/rsvp/{code}`) | Anyone with that guest's link |
| Seeing or declining an invitation to plan an event | Anyone with the link. Accepting it needs a customer account |
| `/api/admin/**` | Admins |
| `/api/vendors/me/**`, services, adding and changing packages, replying to reviews, `/api/payments/**` | Vendors |
| Favourites, events and everything in them, quotations, writing a review, creating a booking, the AI assistant | Customers |
| The rest of `/api/bookings/**` | Customers and vendors, and then only for their own bookings |
| `GET /api/ai/status` | Anyone signed in |
| Health and info endpoints, API docs (development only) | Anyone |

Beyond the role, the server checks that each record belongs to the person asking. A customer asking for another customer's booking gets "not found" (404), the same answer as for a booking that doesn't exist, so the answer doesn't even confirm that the booking exists. The browser tests check this.

Inside an event, the server checks the person's place in its team: viewers can read, editors can change things, and only the owner manages the team. Someone outside the team gets 404, as for an event that doesn't exist.

### Limits

The server limits how much one client can send, so one person can't slow the site down for everyone or fill its database. A client over a limit gets `429 TOO_MANY_REQUESTS` with a `Retry-After` header, or `413` for a body that is too big.

| What | Limit |
|---|---|
| A request body | 512 KB. The photo upload takes a 5 MB file (6 MB in all). A bigger body gets `413 PAYLOAD_TOO_LARGE` before the server reads it |
| Sign-ups | 30 per client address in 15 minutes |
| Sign-ins | 100 per client address in 15 minutes, whatever the email |
| Failed sign-ins | 5 per email and client address in 15 minutes, and 5 wrong current passwords per account when changing the password. Then `429 TOO_MANY_ATTEMPTS` with `Retry-After` |
| Guest RSVP links and team invitation links | 120 views and 30 answers per client address in 10 minutes, counted separately for each kind |
| Photo uploads | 3 at once on the server and one at a time per vendor. Others get `503 UPLOADS_BUSY` or `429 UPLOAD_IN_PROGRESS`, both with `Retry-After` |
| Photo storage | 300 MB of photos on the server in all (`EVENTORA_MEDIA_MAX_TOTAL_MB`). A vendor still waiting for approval may have 3 photos, and the photos of all waiting vendors together may take 50 MB of it (`EVENTORA_MEDIA_WAITING_MAX_TOTAL_MB`). Rejected and suspended vendors can't add photos. Over a limit, the upload gets a `409` that says which |
| A booking | 100 payments (rejected ones and refunds don't count), 20 of them waiting for the vendor at once, 20 refunds per payment, and 500 messages from each side |
| The AI assistant | 20 answers per customer a day, and 60 requests per customer in 10 minutes. One question at a time per customer and 3 at once on the server. Each customer keeps their newest 50 conversations |
| What an account can store | A cap on each list, for example 100 events per account and 1,000 guests per event |

- `eventora.security.address-limits.*` sets the sign-up and sign-in numbers. The defaults leave room for a class or an office behind one address. The `dev` profile raises them to 1,000, because the browser tests sign up and sign in many times from one address.
- An IPv6 address counts per /64 network, the block one home or phone usually gets, so changing address inside it doesn't reset a count.
- Each limit keeps at most 10,000 addresses in memory. When that is full and none has expired, it starts again from empty. So a flood of addresses can reset the counts, but it can't use up the server's memory.
- Outside the photo upload, a form or multipart body must state its length (`Content-Length`), or it gets `411 LENGTH_REQUIRED`. A JSON body sent without a length (chunked) is counted as it is read: past 512 KB it gets `413 PAYLOAD_TOO_LARGE`, and the connection is closed. The app's own pages always send the length.
- These limits count per client address, so behind a reverse proxy they depend on the server seeing each visitor's address. See the open item about the proxy.

### What the server reveals

- Error answers use the app's own format: a code, a short message and, for forms, the fields at fault. Stack traces and Spring's own error messages are turned off.
- The health endpoint says only whether the server is up.
- A database error is logged with the name of the rule that failed and its SQLSTATE only. The database driver is set to leave the row's values out of its errors (`logServerErrorDetail=false`), so an email address or a phone number doesn't end up in the logs.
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
- The demo customer accounts are shared and their passwords are public, so they can book only the demo vendors (`403 DEMO_BOOKING`). A real vendor never gets requests or messages from them, and they never see a real vendor's UPI ID.

### Text people write for others

- Every free-text field refuses the characters below: bookings, quotations, payments, messages, reviews and replies, and complaints; a vendor's profile, services, packages, photo captions and calendar notes; events, guests, RSVP notes, invitations, checklist tasks, budget categories, expenses, shortlist notes and team invitations; registering and editing an account; and the admin's categories, notes and reasons. They refuse:
  - the C0 control characters (U+0000 to U+001F) other than tab, and other than line breaks (CR, LF and the separators U+2028 and U+2029) in a field that may have several lines;
  - DEL and the C1 controls (U+007F to U+009F);
  - the bidi embeddings, overrides and isolates (U+202A to U+202E, U+2066 to U+2069), which can make a reference or an amount read backwards;
  - the zero-width space (U+200B), U+2060 to U+2064 and the byte order mark (U+FEFF);
  - half of a surrogate pair.
- They allow the zero-width joiner and non-joiner (U+200D, U+200C), which Hindi and emoji need, and the left-to-right and right-to-left marks (U+200E, U+200F).
- One-line fields, such as a payment reference, a name, a title, a business name, a tagline, a city or a package inclusion, also refuse line breaks.
- When a field is refused only for these characters, the app says to type the text again instead of pasting it (`errors.HIDDEN_CHARACTERS`).
- Text the server shortens, for a notification or an email subject, is cut between characters as a reader sees them, never inside an emoji or a Hindi letter.

### In the browser

- The app never builds HTML from text. It has no `innerHTML`, `bypassSecurityTrust…`, `eval` or `new Function`, and Angular escapes everything it displays. The only HTML from a string is the fixed OpenStreetMap credit that the map shows, which comes from the app's own code, not from a user.
- Links that a vendor typed (website, Instagram) are shown only if they are `http(s)` addresses. The studio profile form accepts only `https`. Every link that opens a new tab has `rel="noopener noreferrer"`, and links to vendor websites also have `nofollow`.
- There are no API keys in the frontend. The optional AI assistant calls the backend, and only the backend holds the Gemini key (see below).
- After sign-in the app returns you only to a page on the same site. A `returnUrl` that points to another site is ignored, and the browser tests check this.
- The guest reply page and the team invite page have a private link in their address. Both ask search engines not to index them and send no referrer to other sites.
- What the app keeps in the browser's `localStorage`: the sign-in session (`ev.session`), the theme and light/dark choice (`ev.theme`, `ev.mode`), the language (`ev.lang`), the vendors picked for comparison (`ev.compare`) and whether maps may load (`ev.maps`). Signing out removes the session.
- Maps are off until someone presses "Show map", which says that their internet address will go to OpenStreetMap. Until then nothing is loaded from OpenStreetMap.

### The AI assistant

- The Gemini key comes only from `GEMINI_API_KEY`. It goes to Google in a request header, never in an address, and it never appears in logs or in the settings' printed form. Without a key, the assistant answers with built-in tools and nothing goes to Google.
- What goes to Google: the event's type, date, city, guest count and total budget, the catalog's services, the customer's question and the last 10 messages of the conversation, and for vendor picks the candidates' names and taglines. Email addresses, links and phone numbers in any common shape (with spaces, dots, dashes or brackets, with +91 or 0091, or in Hindi digits) are removed first from the customer's text and from vendor names, taglines and the city.
- The model's answer must follow a fixed schema and is checked again against the database: the model never chooses an id, a price, a link or an event, and vendor picks must come from the candidates the server offered. Links, email addresses and phone numbers are taken out of the answer too, and answers are shown as plain text. A vendor's tagline can still steer how the model words its reason for a pick.
- Other people's conversations answer 404. A suspended account can't use the assistant. A removed team member keeps their conversations but no longer sees the event in them. Applying a suggested checklist checks again that the person is an editor of an open event, and works once per answer.
- At most 3 questions wait for Google at once, and one per customer. Others get `503 AI_BUSY` or `429 AI_IN_PROGRESS`, both with `Retry-After`, and a quick tool gives its built-in answer instead. The whole call, Google's reply included, has 20 seconds and 256 KB.
- An answer counts toward the customer's daily limit once the call is sent, even if Google was too slow or the answer was unusable. Only a call Google refused or never got is given back. Google's "too many requests" pauses the model for every customer, for at most 15 minutes.
- The Gemini address must be `https`, because the key goes with every request (plain `http` only for a test server on the same machine). No database connection is held while the server waits for Google.

## The B7 review

The second review was done on 2026-12-30, against the code on GitHub at that date, up to the AI assistant (B6). The admin tools and complaints (B3), merged later that day, were checked only for the points they share with the rest: account checks, limits and uploads. It had three parts:

- a code review of every server module, area by area;
- a dependency audit with free tools;
- a memory check of the Docker image within Render's free 512 MB.

The fixes below came with the review, with tests. The open findings went to the people working on those parts.

### Severity

- **High:** anyone can stop the server or reach other people's data, with no account or with one they can make for free in a minute.
- **Medium:** someone with an account or a shared link can harm other users or slow the site down.
- **Low:** it needs unusual conditions, or the harm is small.
- **Info:** worth knowing or tidying, with no direct harm.

### Fixed

| Severity | Finding | Fix |
|---|---|---|
| High | Big request bodies could stop the server. A JSON body was read whole before it was checked, so 20 requests at once with an 8 MB body to `/api/auth/register`, which needs no account, filled the memory and the server stopped. | Bodies are limited to 512 KB before anything reads them (photo uploads keep their 5 MB limit) |
| High | Photo uploads at the same time could stop the server. Anyone can make a vendor account and upload photos before it is approved. Each 5 MB upload held about 15 MB of memory and a database connection: 20 at once from new accounts took 46 s each and 7 failed, and 40 at once (10 new vendors, 4 each) used up the 512 MB, so Docker stopped the server. | At most 3 uploads are handled at once and one at a time per vendor. The others are answered at once with `503 UPLOADS_BUSY` or `429 UPLOAD_IN_PROGRESS` without taking a database connection. The image also stops Java keeping a photo-sized buffer on every request thread, and gives the heap 40% of the memory instead of half (see [Memory](#memory)) |
| Medium | Sign-ups and sign-ins had no limit per address. Each runs BCrypt, so 40 sign-ins at once with made-up emails slowed every page from 0.08 s to 1 to 3 s, and anyone could make accounts without end. | 30 sign-ups and 100 sign-ins per address in 15 minutes |
| Medium | New vendor accounts could fill the photo storage. The server keeps at most 300 MB of photos in all, and a vendor could upload before an admin approved the account. In the memory check, 62 new vendor accounts with one 5 MB photo each filled it in about a minute, and after that every vendor got `409 MEDIA_STORAGE_FULL`. | Until an admin approves the business, a vendor may have 3 photos (`409 MEDIA_LIMIT_UNTIL_APPROVED`), and the photos of all vendors still waiting may take 50 MB together (`409 MEDIA_WAITING_STORAGE_FULL`). Approved vendors aren't held to the 50 MB, so new accounts can't use up their space. When the 50 MB is full, a new vendor adds photos after approval. Rejected and suspended vendors can't add photos (`409 MEDIA_NOT_ALLOWED`) but can still change or delete the ones they have, and their photos don't count toward the 50 MB, so a suspended vendor's full gallery can't block new vendors |
| Medium | AI calls held request threads. The server has 20, and nothing limited how many waited for Google at once, so one customer sending their 20 daily questions at the same moment could make every page wait for up to 30 seconds. | At most 3 calls wait for Google at once, and one per customer. Others get `503 AI_BUSY` or `429 AI_IN_PROGRESS` at once, without waiting. The whole call has 20 seconds |
| Medium | Failed AI calls weren't counted. A call that timed out or gave an unusable answer went back to the customer's daily limit, and Google's "too many requests" turned the model off for every customer for up to an hour. So one customer could use up the project's free Gemini quota, or keep the AI off for everyone, without using up their own limit. | A call counts once it is sent, unless Google refused it or never got it. A timeout or an unusable answer no longer pauses the model, and Google's "too many requests" pauses it for at most 15 minutes |
| Medium | AI conversations had no cap. Each new question could start a conversation, and the quick tools always answer, so one free account could store thousands of conversations a day. | Each customer keeps their newest 50; older ones are deleted when a new one starts |
| Low | A password over 72 bytes, such as 25 Hindi letters, made sign-up, sign-in and changing the password fail with a server error (500). | It is now a field error that says to use a shorter password |
| Low | The limit tables could grow without bound inside one time window, and an IPv6 client could change address to start a new count. | At most 10,000 addresses, and IPv6 counts per /64 |
| Low | The caps on guests and expenses were checked without locking the event, so bulk imports sent at once could go far past 1,000 guests. | The event is locked first, as for team members |
| Low | Events (100) and favourites (200) per account were counted without a lock, so requests sent at once could go past the cap, by as many as ran at once (at most 20). | A new event or favourite waits for a lock on the account before it counts |
| Low | The 300-task cap on a checklist wasn't checked under the event lock, so tasks added at the same moment could go past it, and the suggested plan could be added twice. | Adding tasks locks the event first |
| Low | AI: phone numbers in some shapes (two together, with brackets or dots, or in Hindi digits) weren't removed before text went to Google, and vendor names and the city weren't cleaned at all. Links and phone numbers in the model's answer were shown as they came. A suspended customer could keep chatting in an existing conversation until their token expired. A removed team member still saw the event's current title in their AI history. Once Google's answer started arriving, there was no time or size limit on reading it, and the Gemini address could be plain `http`, which would send the key unencrypted. | Phone numbers in any common shape, emails and links are taken out of what goes to Google and of what comes back. Suspended accounts can't use the assistant. A removed member no longer sees the event. The whole call has 20 seconds and 256 KB. The address must be `https` (plain `http` only on the same machine) |
| Low | The admin pages, apart from review moderation, took the role from the access token without reading the account again, so an admin who was demoted or suspended kept every admin tool for up to 15 minutes. A suspended vendor kept its own profile for as long, and stayed listed for customers. Access tokens handed out before a password change kept working until they expired. | Every request with an access token reads the account again: a suspended account gets `403 ACCOUNT_SUSPENDED`, and a deleted account, a changed role or a token from before the last password change gets `401 TOKEN_INVALID`. A suspended vendor is hidden like one not yet approved |
| Low | Some database errors were logged with PostgreSQL's detail, which can include values from the row, such as an email address. | The driver leaves row values out of its errors, and the server logs only the rule's name and the SQLSTATE |
| Low | In a booking, payment records the vendor never confirmed counted toward the 100-payment cap and could block a refund, and one side could use up the booking's 500 messages. | Rejected payments and refunds don't count toward the 100, and a customer can have at most 20 waiting for the vendor, so they can't fill the booking before the vendor looks. Refunds have their own limit, 20 per payment. Each side can send 500 messages, counted one after the other under a lock on the booking |
| Low | Free text accepted invisible characters that change the direction of text (Unicode bidi controls), so a message could look different from what it says. | Bookings, quotations, payments, messages, reviews and complaints refuse control characters and invisible or direction-changing ones, and their one-line fields refuse line breaks (see [Text people write for others](#text-people-write-for-others)). Notifications and email subjects are cut between characters |
| Low | That rule covered only bookings, messages, reviews and complaints, so a vendor's business name or tagline, or the texts inside an event, could still read differently from what they say. One-line fields let the line and paragraph separators (U+2028, U+2029) through. | Every free-text field follows the rule (see [Text people write for others](#text-people-write-for-others)), and one-line fields refuse U+2028 and U+2029 too |
| Low | With demo data on, a demo customer could book a real vendor, which showed that vendor's UPI ID to everyone using the shared demo account. | Demo accounts can book only the demo vendors (`403 DEMO_BOOKING`) |
| Low | The address lookup (Nominatim) followed redirects to any host and read replies of any size. | No redirects, and replies up to 64 KB |
| Low | A vendor's stored map location was still shown after address lookup was turned off. | With lookup off, vendor pages and the map show no locations; they come back when it is turned on again, unless the address changed ([MAPS.md](MAPS.md)) |
| Info | Every install sent the public Nominatim the same User-Agent unless it was set, against its usage policy. | The server warns at start when the public Nominatim is used with the default User-Agent |
| Info | A vendor who kept changing their address made the server look it up again each time, up to about 2,880 times a day, and a refusal from Nominatim pauses the lookups of every vendor. | At most 5 lookups per vendor in any 24 hours. The count is kept in memory, so a restart starts it again |
| Info | The budget spreadsheet's formula guard missed the full-width forms of `=`, `+`, `-` and `@` and a leading line break. | Those get the apostrophe too |
| Info | A JSON body sent without a length that went past 512 KB got `400 MALFORMED_REQUEST`, as if it were broken. | It gets `413 PAYLOAD_TOO_LARGE`, as a body with a length does, and the connection is closed |
| Info | A token without an expiry time would have been accepted forever. The server never makes one, but nothing refused it. | Such tokens are refused |
| Info | The assistant page said only the event's type, city, date, guests and budget go to the AI, but the question, the last 10 messages and vendor names and taglines go too. | The page now says what goes to Google |
| Info | The API docs said only the event's owner can book, but an editor can too, and the booking is then the editor's. | The docs say so now ([API.md](API.md), [BOOKING_WORKFLOW.md](BOOKING_WORKFLOW.md)) |
| Info | A guest's calendar file showed the event's internal id. | Its id now comes from a hash of the guest's link |
| Info | Removing a favourite told an unapproved vendor apart from one that doesn't exist. The error for an unknown event category repeated the text sent. A name at sign-up could have line breaks. | All three fixed |

### Open

Medium:

- **Taking over an invitation to plan an event.** Email addresses aren't confirmed, so whoever registers the invited address first can accept the invitation. Someone who sees the link, for example in a group chat, and guesses the address from the masked one on the invite page could join the team and see guests' phone numbers and the budget. Until addresses are confirmed, send an invitation link only to the person invited.

Low:

- Failed sign-ins: the check and the count are separate steps, so many guesses sent at the same moment all get through before the count reaches 5. The new sign-in limit bounds this to 100 per address in 15 minutes.
- A refresh token used again within 30 seconds of being replaced starts a second chain instead of ending the sign-in. A sign-in renewed at least every 30 days never ends.
- The default profile is `dev`. Starting the server without `SPRING_PROFILES_ACTIVE` gives the demo accounts (including an admin whose password is in the README), Swagger and a made-up key. The Docker image sets `prod`. Set `SPRING_PROFILES_ACTIVE=prod` anywhere other than a developer machine.
- A rejected vendor keeps its photos (at most 3), which count toward the 300 MB but not toward the 50 MB for vendors still waiting. So vendor accounts made again and again can take more of the photo storage, but only as fast as an admin rejects them.
- Large uploads at the same time still hold request threads while their bodies arrive, because the server reads a body before it can refuse it. With 40 uploads of 5 MB at once, most other requests answered in 0.02 to 0.04 s, but the slowest took 2.7 to 5.9 s.
- Accounts are free, so many customer accounts together can still use up the project's free Gemini quota, 20 answers each a day. The assistant then answers with its built-in tools until Google's quota comes back.

Info: guests' phone numbers and emails are visible to the event's viewers, not only its editors (a choice still to make).

### Done well

- Every record is checked against the person asking, and other people's records answer 404, like records that don't exist.
- Tokens: the algorithm is fixed to HS256, and the issuer, user id, role and now the expiry are checked. Refresh tokens are 32 random bytes, stored only as SHA-256, and sent only in an `HttpOnly`, `SameSite=Strict` cookie for `/api/auth`.
- RSVP and invitation links are 256-bit random codes. Invitation codes are stored only as hashes, and a code's shape is checked before the database is asked.
- No SQL is built from text: every value is a bound parameter, and search escapes `%` and `_`.
- Money uses exact decimals with database checks. Double booking is stopped by a row lock and a database exclusion constraint.
- Public vendor data carries no phone number, email, street address, UPI ID or user id, and the "rough area" map pin is rounded on the server.
- The budget spreadsheet guards against formulas, and calendar files are escaped.

### Dependencies

| Check | Result |
|---|---|
| `npm audit` in `frontend/` (500 packages) and `e2e/` (7 packages) | 0 known vulnerabilities |
| The backend's 173 Maven packages, checked against the [OSV](https://osv.dev) database, which includes GitHub's advisories | 0 known vulnerabilities. A version with known problems (jackson-databind 2.9.0) was checked the same way and was reported, so the check works |
| The Docker base image's operating system packages | Not checked: no image scanner was run |

### Memory

Render's free plan gives 512 MB. The image gives Java 40% of it as heap (`-XX:MaxRAMPercentage=40`, about 200 MB), with 20 request threads, 5 database connections, and a class-data-sharing archive made when the image is built.

The check ran the image in Docker with a 512 MB limit and no swap, with demo data on and PostgreSQL in another container. "Before" is the image before the fixes (the load and body rows ran on the code before the AI assistant, the upload rows with it); "after" is the final image. Memory is what `docker stats` shows, except where it says RSS (the Java process's own memory). The address limits were raised for the load rows, which sign up 600 customers from one address, and left as they are for the sign-in rows.

| Case | Before | After |
|---|---|---|
| Idle after start | 262 to 297 MB, started in 19 to 23 s | 260 MB, started in 11 to 14 s |
| 600 new customers, 20 at a time: sign-up, sign-in, the catalog and map, an event with suggested tasks, 40 guests, budget, spreadsheet and calendar files (15,600 requests) | All answered 200 or 201 in 137 s, at most 298 MB | All answered 200 or 201 in 84 to 92 s, at most 299 MB |
| Sign-ins with made-up emails, 40 at a time | 16 to 17 a second, all refused (401). Other pages slowed from 0.08 s to 1.2 to 2.7 s | After 100, `429` with `Retry-After`. The home page took 0.05 s in the middle and 2.7 s at worst, while the first 100 ran |
| 40 sign-ups from one address | No limit | 30 accepted, then `429` |
| 20 to 40 requests at once with an 8 MB body | The heap filled and the server stopped | All refused with `413` in about a second; pages answered in 0.05 s just after |
| 20 new vendors upload a 5 MB photo at the same moment | 13 saved and 7 failed (500) after waiting 36 s for a database connection; 46 s an upload | 3 to 6 saved, the others got `503 UPLOADS_BUSY`; all answered within 7 s |
| 10 new vendors upload 4 photos each at the same moment | Memory rose from 329 to 506 MB within seconds and Docker stopped the server | 7 to 10 saved, the others got `429` or `503` within 10 s. The home page took 0.02 to 0.04 s in the middle and 2.7 to 5.9 s at worst (see Open) |
| 40 new vendors at once, again and again | Not run (the server had stopped) | 6 to 16 saved each round, the others got `503`, until the photo storage was full. At most 427 MB RSS, and the limit was never reached. This ran before the photo limit for vendors waiting for approval; with it, new vendors stop at 3 photos each and 50 MB in all (see [Fixed](#fixed)) |

Where the memory goes with the heap full: Java needs about 230 MB besides the heap. The class-data-sharing archive takes 114 MB (Java moves it to a random address at start, so its pages become the process's own), compiled code 23 MB, other class data 35 MB, and about 25 MB is outside Java's own count (image and zip code). Two settings in the image changed because of this:

- `-Djdk.nio.maxCachedBufferSize=262144` is new. Java kept a buffer as big as the photo on every request thread that had read an upload, and never gave it back: 40 to 60 MB after a few rounds of uploads. With the setting it stays at about 2 MB.
- `-XX:MaxRAMPercentage=40` instead of 50. With half the memory for the heap, filled from the start (`-XX:+AlwaysPreTouch`, the worst case) and then put through the uploads and the load above, the process reached 495 MB RSS, 17 MB below the limit. One round of uploads took 92 s instead of 5 to 13 s, because the system was freeing file cache to stay under the limit. With 40%, the same run reached 436 MB, every round took 4 to 7 s, and the heap never ran short: at most 121 MB was in use, and garbage collection took 2.5% of the time (the longest pause was 2 s).

So 512 MB is enough for the demo, with about 75 MB to spare in the worst case measured, as long as the upload limit and both settings stay. Setting `JAVA_OPTS` on the host replaces all of the image's Java settings, so keep them in it. Locally Java saw 12 processors; on Render it sees fewer and starts fewer threads, which needs a little less memory.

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

The review did not cover the backend's Maven dependencies or the server parts of Phases 4 to 8, which weren't merged then. The B7 review above covers both.

## Open items

- **The Content Security Policy depends on how the app is served.** The one-container image sends it, with the hashes of the page's three small inline scripts worked out when the server starts. It was checked in Edge on 13 pages with the map shown. When a separate web server serves the frontend ([Your own server](DEPLOYMENT.md#your-own-server)), set the policy there: [DEPLOYMENT.md](DEPLOYMENT.md#4-security-headers) has it, and `node scripts/csp-hashes.mjs` in `frontend/` prints the hashes for the current build.
- **The access token is kept in `localStorage`.** That keeps every API call free of CSRF problems. The cost is that a script running on the site could read the access token and use it until it expires (15 minutes), unless the password is changed or the account suspended first, which stops it at once. The refresh token is in an `HttpOnly` cookie that scripts can't read. The app gives scripts no way in (no unsafe HTML, no third-party scripts), and a Content Security Policy is the second line of defence.
- **The limits behind a reverse proxy.** With `SERVER_FORWARDHEADERSSTRATEGY=native`, the server trusts `X-Forwarded-For` from a proxy on a private network, and counts each visitor separately (tested locally, including a visitor who sends a made-up address). Whether Render's proxy connects from such an address isn't documented, so it is only known after the first deploy: the smoke test's HSTS line shows it. If the proxy isn't trusted, every request seems to come from the proxy, so every limit counted per address (see [Limits](#limits)) becomes one count for the whole site: 30 sign-ups in 15 minutes for everyone, 30 RSVP answers in 10 minutes for all guests, and someone who knows an account's email can keep that account from signing in for up to 15 minutes. See [DEPLOYMENT.md](DEPLOYMENT.md#behind-a-proxy-the-visitors-address-and-https).
- **Email addresses aren't confirmed.** Registering doesn't check that the address belongs to the person. So whoever registers an invited address first can accept an invitation to plan an event (see the B7 review), and sign-up says when an address already has an account (`409 EMAIL_TAKEN`); the sign-up limit slows down anyone checking many addresses. With notification emails on (`EVENTORA_MAIL=smtp`), an account registered with someone else's address would email them that account's notifications until they turn the emails off with the link in each email. Address confirmation is a possible follow-up; [EMAIL.md](EMAIL.md#limits) has the details. Emails are plain text, their subject is kept to one line so user text can't add headers, and links in them point only to the app.
- **A vendor's UPI ID is as safe as the vendor's password.** Someone who signs in as the vendor could change it, and customers would then pay them. Changing it doesn't ask for the password again or tell the vendor; both are possible follow-ups.
- **HTTPS** is the job of the web server or host in front of the app. The app itself serves plain HTTP. In the one-container image it sends HSTS when it can tell the visit was over HTTPS (see the item above).
- **The default database password** (`eventora`) is only for a local database. Use a long random password anywhere else.
- **Map tiles.** OpenStreetMap's own tile servers are meant for light use, with the credit shown. A busy production site should use its own tile server or a tile provider.
