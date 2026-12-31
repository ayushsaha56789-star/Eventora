# Eventora — REST API Catalogue

- Base path is `/api`.
- Live documentation: Swagger UI at `http://localhost:8080/swagger-ui.html`.
- Language: text the server writes for the reader (notifications) follows `Accept-Language`: Hindi for `hi`, English otherwise. The app sends the page's language with every call.
- Free text refuses control characters and the invisible or direction-changing ones (such as U+202E, which shows the text after it backwards): 400 `VALIDATION_FAILED` with the field and the message "Remove the control or hidden formatting characters from this text." This covers every text a person types: messages, reasons and admin notes, payment references, quotation terms and line items, reviews and complaints, the vendor profile, services, packages, photo captions and calendar notes, events, guests, invitations and RSVP notes, checklist tasks, budget categories and expenses, shortlist notes, team invitations, and names, cities and business names on an account. Hindi, emoji, tabs and line breaks are fine. One-line fields (names, titles, cities, emails, websites, service areas, package inclusions, line item labels, payment references, review titles, complaint subjects, photo captions) refuse line breaks too, including U+2028 and U+2029.

**Access column:** `public` · `auth` = any logged-in user · `C` customer · `V` vendor · `A` admin · `member` = OWNER/EDITOR/VIEWER of the event (writes need OWNER or EDITOR).

**Status column:** ✅ = implemented. Every endpoint listed here is implemented.

The response envelope and error format are described in [ARCHITECTURE.md](ARCHITECTURE.md#api-conventions).

**Size of a request (B7).** A request body can be at most 512 KB, except the photo upload (5 MB a file). The largest real body, an import of 200 guests, is under 300 KB.

- A body that declares a longer length gets 413 `PAYLOAD_TOO_LARGE` before anything reads it.
- A body without a declared length (chunked, or HTTP/2) is counted as it is read and gets the same 413 once it passes the limit. Either way the connection is closed, as the rest of the body isn't read.
- A form or multipart body anywhere but the photo upload must declare its length, or it gets 411 `LENGTH_REQUIRED`.

## /api/auth
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/auth/register` | public | Register a customer, or a vendor with a business name, city and primary category. Signs in like login. While an admin has closed sign-ups of that kind (settings `registration.customersOpen` and `registration.vendorsOpen`), answers 403 `REGISTRATION_CLOSED`; existing accounts still sign in.<br>30 sign-ups per client address in 15 minutes, then 429 `TOO_MANY_REQUESTS` with `Retry-After` | ✅ |
| POST | `/api/auth/login` | public | Email + password (+ optional `rememberMe`) → access token and user summary, plus the refresh cookie.<br>5 failed attempts for one email from one address in 15 minutes give 429 `TOO_MANY_ATTEMPTS`. 100 sign-ins of any email from one address in 15 minutes give 429 `TOO_MANY_REQUESTS`. Both come with `Retry-After` | ✅ |
| POST | `/api/auth/refresh` | refresh cookie | A new access token and a new refresh cookie. Needs the `X-Requested-With` header | ✅ |
| POST | `/api/auth/logout` | refresh cookie | Ends this sign-in and removes the cookie. Needs the `X-Requested-With` header. Always answers 200 | ✅ |
| GET | `/api/auth/me` | auth | Current user from the token | ✅ |

**Passwords and names.** A password has 8 to 72 characters and at most 72 bytes in UTF-8 (bcrypt reads no further). A Hindi letter takes 3 bytes and an emoji 4, so such passwords must be shorter: a longer one is a field error on the password field, not a server error. The name at sign-up must be on one line.

The limits per address (`eventora.security.address-limits.max-sign-ups`, `max-sign-ins` and `window`) leave room for a classroom or an office behind one address. Local runs raise them.

**Staying signed in.**

- The access token (a JWT, sent as `Authorization: Bearer …`) lasts 15 minutes (`EVENTORA_JWT_EXPIRY`).
- Sign-in also sets the refresh cookie `ev_refresh`: `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, and `Secure` outside the `dev` profile. Its value is never in a response body.
- With `"rememberMe": true` the cookie is kept for 30 days, and every refresh starts the 30 days again. Without it, the cookie ends when the browser closes, and the server forgets it after 12 hours unused.
- Each refresh token works once and is replaced. A token used again more than 30 seconds after it was replaced ends that sign-in: someone has a copy. Within the 30 seconds (two tabs refreshing at once), both get a new token.
- Refresh answers 401 `SESSION_ENDED` when the cookie is missing, unknown, expired or ended, and removes the cookie. A suspended account gets 403 `ACCOUNT_SUSPENDED`, and all of its sign-ins end. The new access token carries the account's role as it is now.
- Every request with an access token reads the account again, so a change applies at once:
  - a suspended account gets 403 `ACCOUNT_SUSPENDED` from every endpoint that needs sign-in. Public pages still answer, as they would for a guest;
  - a token of a deleted account, a token whose role is no longer the account's, and a token issued before the account's last password change get 401 `TOKEN_INVALID` from every endpoint, public ones too, so the app renews it or signs out. A token's time is in whole seconds, so one issued in the same second as the change still works.
- Refresh and logout answer 403 `FORBIDDEN` without the `X-Requested-With` header. Another site can't add that header, so it can't use the cookie.
- The cookie works only when the frontend and the API are on the same site (the frontend calls `/api` on its own site).

## /api/users
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/users/me` | auth | Full profile (customer or vendor details included), with `emailNotifications` (the person's choice, on for new accounts) and `emailAvailable` (whether this server sends emails: `smtp` mode, see [EMAIL.md](EMAIL.md)). A vendor's details include `upiId` once they have added one | ✅ |
| PATCH | `/api/users/me` | auth | Update name, phone, city, preferred language, `emailNotifications` and, for a vendor, `upiId` (each field optional; one left out keeps its value). `upiId` is `name@handle`, such as `asha.decor@okhdfcbank`, saved in lower case; `""` removes it. Customers, admins and demo vendors can't set one (400 `fields.upiId`) | ✅ |
| PUT | `/api/users/me/password` | auth | Change the password: `currentPassword`, `newPassword` (the sign-up rules: 8 to 72 characters and at most 72 bytes, at least one letter and one number, different from the current one) and optional `rememberMe`. Ends every sign-in of the account and answers like login, with a new access token and refresh cookie for this device (`rememberMe` as this device had it). A wrong current password is 400 `WRONG_PASSWORD` with `fields.currentPassword`, never 401, so the app doesn't sign out; after 5 of them in 15 minutes it answers 429 `TOO_MANY_ATTEMPTS` with `Retry-After` (sign-in itself is not held back). Demo accounts get 403 `DEMO_ACCOUNT`, so their published password keeps working. Access tokens issued before the change stop working at once (401 `TOKEN_INVALID`), so other devices are signed out; the one in this answer works | ✅ |

## /api/categories
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/categories/events` | public | Event categories, optionally filtered by `?group=` | ✅ |
| GET | `/api/categories/events/{code}` | public | One event category with its suggested services | ✅ |
| GET | `/api/categories/vendors` | public | Vendor (service) categories | ✅ |

## /api/home
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/home` | public | Homepage feed: stats, trending events, featured vendors, budget-friendly packages | ✅ |

## /api/vendors
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/vendors` | public | Search approved vendors.<br>Text filters: `q`, `category`, `eventType`, `city`.<br>Package filters: `minPrice`, `maxPrice` (0–100,000,000) and `guests` (1–100,000). A vendor matches when **one** active package fits all three. With `guests`, a per-guest price is compared as price × guests.<br>`rating` (0–5): vendors with no reviews never match a rating above 0.<br>`sort`: `recommended` (default) · `price_asc` · `price_desc` · `rating` · `newest`. Price sorts use the starting price, whose unit can differ, so treat them as a guide.<br>`page`, `size` | ✅ |
| GET | `/api/vendors/{slug}` | public | Vendor detail: profile, categories, service areas, active services with packages (cheapest first), cancellation policy and rating summary. The slug ignores case. Phone, email and address are **not** returned; customers reach vendors through a booking request (P3). The cover photo is `coverImageUrl`; the rest of the gallery is shown only in the vendor's studio for now | ✅ |
| GET | `/api/vendors/{slug}/reviews?page&size` | public | `{summary, reviews}`: the rating summary (average, count, stars 5 to 1) and a page of reviews, newest first. Every review is verified (from a completed booking). Hidden reviews are left out. See [PHASE5_API.md](PHASE5_API.md#6-verified-reviews) | ✅ |
| GET | `/api/vendors/{slug}/availability?from&to` | public | Busy days for the date picker: blocked days and confirmed booking times only, nothing about customers. Defaults to the next 60 days; at most 92 days at a time | ✅ |
| GET | `/api/vendors/map?bbox=` | public | Vendor pins inside a map area: `{pins, truncated}`.<br>`bbox` is `west,south,east,north` in degrees: four plain decimals (no exponents), in range, west < east, south < north, at most 5° each way. Anything else is 400 `VALIDATION_FAILED` on `fields.bbox`.<br>Takes the same filters as `/api/vendors` (`q`, `category`, `eventType`, `city`, `minPrice`, `maxPrice`, `guests`, `rating`); no sort or paging.<br>Each pin: `slug`, `businessName`, `primaryCategory`, `city`, `location` (see below), `demo`. Vendors without a shown location are left out. At most 200 pins, recommended first; `truncated` is true when more matched. The area is compared with the **shown** point, so a small area can't find the stored point of an `AREA` location.<br>The results map asks for the areas around the cities on the current page and pins the vendors of that page | ✅ |
| GET | `/api/vendors/me` | V | Own business profile and verification status | ✅ |
| GET/PUT | `/api/vendors/me/profile` | V | The studio profile form: business details, categories (up to 6) and service areas (up to 20) in one save, with `version` for optimistic locking (409 `CONCURRENT_UPDATE`). Phone, email and address stay private | ✅ |
| GET/POST | `/api/vendors/me/media` | V | The gallery, and uploading a photo (multipart `file`, optional `caption`): JPEG, PNG or WebP by content, at most 5 MB and 24 photos (3 until an admin approves the business, none while rejected or suspended: 409 `MEDIA_LIMIT_UNTIL_APPROVED`, `MEDIA_WAITING_STORAGE_FULL`, `MEDIA_NOT_ALLOWED`), stored without EXIF/GPS in the database.<br>A vendor sends one photo at a time (429 `UPLOAD_IN_PROGRESS` while another is uploading), and the server takes three at once (503 `UPLOADS_BUSY` after a second's wait). Both come with `Retry-After: 5` | ✅ |
| PATCH/DELETE | `/api/vendors/me/media/{id}` · POST `/{id}/cover` | V (owner) | Change a caption, delete a photo, or make it the cover | ✅ |
| GET | `/api/media/{id}` | public | A photo file, with an `ETag` and a long cache | ✅ |
| GET | `/api/vendors/me/services` | V | Own services with their packages, active and paused | ✅ |
| GET | `/api/vendors/me/calendar?from&to` | V | Blocked days (with private notes) and confirmed bookings | ✅ |
| PUT/DELETE | `/api/vendors/me/calendar/{date}` | V | Block a day with an optional private note, or unblock it. Past days can't change | ✅ |
| GET | `/api/vendors/me/stats?year` | V | Earnings and numbers for a year: booked value, received, still due, refunded, by month, plus conversion and rating. Worked out in Java | ✅ |
| GET | `/api/vendors/me/reviews?page&size` | V | Own reviews, same shape as the public list | ✅ |

**Vendor location (B5, ✅).** `GET /api/vendors/{slug}` and the map pins have an optional `location`:

```json
"location": { "latitude": 18.52, "longitude": 73.86, "precision": "AREA" }
```

- `precision` is `EXACT` or `AREA`. The frontend draws `EXACT` as a pin and `AREA` as a circle about 1.5 km across.
- `AREA` is the default. The server rounds it to 0.01° (about 1 km) before sending it, so a home business never shows its street; the stored point never leaves the server. `EXACT` (the point as looked up) only when the vendor picks it.
- Vendors pick it with the optional `locationPrecision` on `PUT /api/vendors/me/profile`: `AREA` or `EXACT`, in any case. Left out or null, the current choice stays; anything else gives `400 VALIDATION_FAILED` with `fields.locationPrecision`. `GET /api/vendors/me/profile` returns it.
- `location` is missing until the server has looked up the vendor's **current** address and city. It is missing for demo vendors, vendors without an address, when geocoding is off (the default), and after an address change until the new address is looked up.
- The server looks up addresses itself with OpenStreetMap Nominatim, only when `EVENTORA_GEOCODING_ENABLED=true`: once per address change, cached in the database, at most 1 request per second, with an identifying User-Agent, as Nominatim's usage policy asks. Only the address and city are sent. The browser never calls Nominatim. See [MAPS.md](MAPS.md).
- Without a location, maps show approximate city areas from a built-in list of public city centres, and say so.

## /api/services and /api/packages
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/services` | V | Create a service under one of the vendor's own categories (own services are listed at `/api/vendors/me/services`) | ✅ |
| PUT/DELETE | `/api/services/{id}` | V (owner) | Update or pause (`active: false`), or delete one that no booking uses | ✅ |
| POST | `/api/packages` | V (owner of `serviceId`) | Create a package. The vendor's starting price is worked out again in Java after every change | ✅ |
| PUT/DELETE | `/api/packages/{id}` | V (owner) | Update or pause, or delete one that no booking uses. Bookings keep the price they were made at | ✅ |
| GET | `/api/packages/compare?ids=1,2,3` | public | Side-by-side data for 1–3 distinct packages, in the order asked. Each item includes its vendor card, service and category. The cancellation policy falls back to the vendor's. Unknown packages, inactive packages and packages of unapproved vendors give 404 | ✅ |

## /api/favourites
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/favourites` | C | My favourite vendors, newest first: `{vendor, savedAt}`. Vendors that are no longer approved are left out | ✅ |
| PUT/DELETE | `/api/favourites/{slug}` | C | Add or remove a vendor, returning `{slug, favourite}`. Both are idempotent. Only approved vendors can be added. Removing always works. At most 200 favourites (409 `FAVOURITES_LIMIT`), also when requests arrive at once | ✅ |

## /api/events
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/events` | C | My events, soonest first / create an event (201). Rules: `eventType` is a code from `/api/categories/events` (`custom` needs `customCategoryName`); the date is today or later and within 3 years; `startTime` and `endTime` are both empty or both set, with the end after the start. At most 100 events (409 `EVENTS_LIMIT`), also when requests arrive at once | ✅ |
| GET/PUT/DELETE | `/api/events/{id}` | member / OWNER,EDITOR / OWNER | Read, replace or delete. Another user's event gives 404. With open bookings the date and times can't change (409 `EVENT_HAS_ACTIVE_BOOKINGS`). An event with any booking can't be deleted (409 `EVENT_HAS_BOOKINGS`) | ✅ |
| GET | `/api/events/{id}/overview` | member | `{event, bookingsByStatus, openBookings, agreedTotal, paidTotal, budgetRemaining, daysToGo}`. Tasks and RSVPs have their own endpoints ([planning tools](#planning-tools-budget-checklist-guests-and-rsvp)) | ✅ |
| GET/POST | `/api/events/{id}/members` | member / OWNER | The team `{eventId, myRole, myMemberId, canManage, memberLimit, members}` / invite by email: `{email, role: EDITOR \| VIEWER}` → the new member row (201) with its link code, the only answer that has it. At most 20 people an event (409 `MEMBERS_LIMIT`) | ✅ |
| PATCH | `/api/events/{id}/members/{memberId}` | OWNER | Change a role: `{role: EDITOR \| VIEWER}` → the member row | ✅ |
| DELETE | `/api/events/{id}/members/{memberId}` | OWNER / the member | The owner removes someone or cancels an invitation; a member removes their own row to leave | ✅ |
| POST | `/api/events/{id}/members/{memberId}/link` | OWNER | A new private link for an invitation that hasn't been accepted (open, expired or declined; a declined one goes back to INVITED). The old link stops working. Returns the member row | ✅ |
| GET | `/api/events/invites/{token}` | public | What the private link shows before signing in (below). Rate-limited (429 `TOO_MANY_REQUESTS`) | ✅ |
| POST | `/api/events/invites/{token}/accept` | C | Join the event: `{eventId, role}` | ✅ |
| POST | `/api/events/invites/{token}/decline` | public | Say no; no account needed. Returns the updated preview | ✅ |
| GET/POST | `/api/events/{id}/shortlist` | member / OWNER,EDITOR | The shortlist `{eventId, canAdd, canVote, limit, items}`, in the order the options were added / add `{vendorSlug, packageId \| null, note \| null}` → the item (201). At most 50 options (409 `SHORTLIST_LIMIT`) | ✅ |
| DELETE | `/api/events/{id}/shortlist/{itemId}` | OWNER,EDITOR or whoever added it | Remove an option and its votes | ✅ |
| POST | `/api/events/{id}/shortlist/{itemId}/vote` | member | `{vote: UP \| DOWN \| null}`; `null` takes the vote back. Returns the item | ✅ |

### Planning together (Phase 8)

These power the **Team** tab of each event (`/app/events/:id/team`) and the invitation page (`/join/:token`). The shapes are in `frontend/src/app/core/api/team.models.ts`. In short:

- **Members.** Each row is `{ id, role: OWNER | EDITOR | VIEWER, status: INVITED | ACCEPTED | DECLINED, name, email, you, invitedAt, respondedAt, inviteToken, inviteExpiresAt }`.
  - The owner's own row is created with the event (`ACCEPTED`, `invitedAt` null). There is only one OWNER, and that role can't be given, changed or removed.
  - `name` is set once someone accepts.
  - `email` goes to the owner, and to each member for their own row; others get null.
  - `inviteToken` is the private link code. It is 32 random bytes, base64url without padding (43 characters, `[A-Za-z0-9_-]`). The server keeps only its SHA-256 hash, so the code is in the one answer that made it: the invitation (POST) or a new link (POST `…/link`). The team list always sends null. The page builds the link `/join/{token}` and shows it once, for the owner to copy and share; a lost link is replaced with a new one.
  - The server sends no email. The owner shares the link themselves.
  - Invitations expire after 14 days (`inviteExpiresAt`).
  - `memberLimit` is 20. It counts everyone except declined invitations, the owner included.
  - `canManage` is true for the owner while the event is being planned (not cancelled or completed).
  - Deleting the event removes its team, shortlist and votes with it.
- **Invitation preview.** `{ event: { title, eventType, customCategoryName, eventDate, city, demo }, invitedBy, role, inviteEmail, status, open, closedReason: ACCEPTED | DECLINED | EXPIRED | EVENT_CLOSED | null, expiresAt }`.
  - `inviteEmail` is masked (`as***@example.com`), so the link doesn't reveal the address.
  - A code that is unknown, or not 43 link characters, is 404 `NOT_FOUND`, the same as one that never existed.
  - Accepting needs a CUSTOMER account whose email matches the invitation, case ignored (403 `INVITE_EMAIL_MISMATCH` otherwise). Email addresses aren't confirmed, so this protects an address only once it has an account: whoever registers the invited address first can accept. Send a link only to the person invited (open in [SECURITY.md](SECURITY.md)).
  - The preview, accepting and declining are limited per client address, like RSVP links: 120 previews and 30 answers every 10 minutes (429 `TOO_MANY_REQUESTS`).
  - The owner gets a notification when someone joins (`MEMBER_JOINED`, linking to the Team tab) or declines (`INVITE_DECLINED`).
- **Shortlist items.** `{ id, vendor: { slug, businessName, city, primaryCategory, ratingAvg, reviewCount, coverImageUrl, demo }, package: { id, name, price, priceUnit, demo } | null, note, addedBy: { memberId, name }, addedAt, up, down, myVote, votes: [{ memberId, name, vote, you }], available, canRemove }`.
  - `package` null means the vendor in general, with no package chosen. Only an approved vendor can be added, and only an active package of theirs (404 otherwise).
  - `note` is at most 300 characters, trimmed; empty becomes null.
  - `available` turns false once the vendor or package is no longer offered (paused, or the vendor no longer approved). Votes on it are refused (409 `SHORTLIST_UNAVAILABLE`), and it can still be removed. A deleted package takes its option with it.
  - `limit` is 50 options per event. Prices and ratings come from the vendor's own data; nothing is invented.
  - `canAdd` is for the owner and editors, `canVote` for every member, both only while the event is being planned.
  - Each member has at most one vote per option. Sending the same vote again changes nothing.
  - Someone who leaves takes their votes with them; the options they added stay.
- **Who paid.** Each expense, in `GET /api/events/{id}/budget` and the expenses list, has `paidBy: { memberId, name } | null`. The key is always there; a server without this leaves it out, and the Team page says so. The name is kept on the expense, so it stays on record after the person leaves. The split between members is worked out on the page; no money moves through the app.
- **Rights.** Every endpoint checks the caller's membership on the server. A non-member gets 404, like any other event that isn't theirs. Editors can do what the owner can except manage people; viewers read and vote. Once the event is cancelled or completed, nothing here changes (409 `EVENT_CLOSED`).
- Error codes:
  - `MEMBER_EXISTS` (409): the email is already a member or has an open invitation.
  - `MEMBERS_LIMIT` (409)
  - `CANNOT_INVITE_SELF` (400)
  - `OWNER_ROLE_FIXED` (409)
  - `OWNER_CANNOT_LEAVE` (409)
  - `INVITE_EMAIL_MISMATCH` (403)
  - `INVITE_CLOSED` (409): accepted, declined, expired or the event closed. The page reloads the preview.
  - `SHORTLIST_DUPLICATE` (409): the same vendor and package is already on the list.
  - `SHORTLIST_LIMIT` (409)
  - `SHORTLIST_UNAVAILABLE` (409): the option is no longer offered.
  - `PACKAGE_NOT_OF_VENDOR` (400)
  - `PAYER_NOT_MEMBER` (400): the payer must be an accepted member of this event.
  - `EVENT_OWNER_ONLY` (403): managing people is for the owner.
  - `EVENT_READ_ONLY` (403): a viewer trying to change something, or removing an option someone else added.
  - `EVENT_CLOSED` (409)

## /api/bookings
"Party" means the booking's customer or vendor. Anyone else gets 404, and admins get 403: they read every booking at `/api/admin/bookings`. Times are India time. Every detail response has `actions`, the list of what the caller may do next.

| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/bookings` | C (event owner or editor) | `{eventId, vendorSlug, packageId?, startTime?, endTime?, guestCount?, note?}` → REQUESTED (201). An editor of the event can send one too. The booking's customer is whoever sent it, so an editor's request is in the editor's bookings, not the owner's, and stays theirs if they leave the team. Without times, the event's times are used, and with none at all the whole day. Refused for vendors that aren't listed (not approved, or their account is suspended: 404), a blocked day (409 `VENDOR_UNAVAILABLE`), a slot that overlaps a confirmed booking (409 `BOOKING_CONFLICT`), a second open request to the same vendor and package for the event (409 `DUPLICATE_REQUEST`), or package guest limits (400 `fields.guestCount`). At most 30 open requests per event. The demo customer accounts, whose passwords are public, can book only the demo vendors (403 `DEMO_BOOKING`) | ✅ |
| GET | `/api/bookings` | C / V | My bookings: the customer sees their own, the vendor sees requests sent to them. `?status=`, `page`, `size`. Customers can add `?eventId=` for their bookings of one event (404 if they aren't a member of it); a vendor sending `eventId` gets 400 `fields.eventId` | ✅ |
| GET | `/api/bookings/{id}` | party | `{booking, quotations, payments, upi?}`. `upi` is `{upiId, payeeName}`: only for the booking's customer while they can record a payment, and only when the vendor is approved, not a demo, and has a UPI ID ([Paying by UPI](BOOKING_WORKFLOW.md#paying-by-upi)). Every answer that returns the booking detail, such as accepting a quotation, carries it the same way | ✅ |
| POST | `/api/bookings/{id}/accept` | V | REQUESTED → ACCEPTED at the package estimate. Without a package or price, a quotation is needed first (409 `QUOTATION_REQUIRED`) | ✅ |
| POST | `/api/bookings/{id}/reject` | V | REQUESTED or QUOTATION_SENT → REJECTED, with a reason | ✅ |
| POST | `/api/bookings/{id}/confirm` | V | ACCEPTED → CONFIRMED. Locks the vendor, then checks for overlaps (409 `BOOKING_CONFLICT`); the database's exclusion constraint backs this up | ✅ |
| POST | `/api/bookings/{id}/complete` | V | CONFIRMED → COMPLETED, once the booking has started (409 `TOO_EARLY_TO_COMPLETE`) | ✅ |
| POST | `/api/bookings/{id}/cancel` | party | → CANCELLED, with a reason. A vendor rejects open requests instead (409 `USE_REJECT`) | ✅ |
| GET | `/api/bookings/{id}/history` | party | Status audit trail: `{fromStatus, toStatus, changedBy, note, noteCode, quotationVersion, createdAt}`. What the server notes itself is a `noteCode` (`QUOTATION_SENT`, `QUOTATION_ACCEPTED`, `QUOTATION_DECLINED`) with the quotation's `quotationVersion`, for the app to write in the reader's language; both are null otherwise. `note` is only ever someone's own words, such as the reason for declining | ✅ |

## /api/quotations
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/bookings/{id}/quotations` | V | `{amount, advanceAmount?, validUntil, terms?, lineItems?}` → QUOTATION_SENT (201). Line items must add up to the amount; the advance can't exceed it. A revision marks the previous version SUPERSEDED. At most 20 versions (409 `QUOTATION_LIMIT`) | ✅ |
| GET | `/api/bookings/{id}/quotations` | party | All versions, newest first | ✅ |
| POST | `/api/quotations/{id}/accept` | C | Accept the latest quotation → booking ACCEPTED, with the agreed amount and advance fixed. Older or expired versions give 409 | ✅ |
| POST | `/api/quotations/{id}/decline` | C | Decline, with a reason → booking REJECTED. The customer can send a new request | ✅ |

## /api/payments
Payments are **records**: they record what the two parties say happened, and no money moves through Eventora. The payment status is worked out in Java from the confirmed records (`PaymentStatusCalculator`). Payments open once the booking is ACCEPTED. A customer can pay the vendor by UPI from the booking page: the app builds a `upi://pay` link and a QR code from the detail's `upi`. That money goes from bank to bank outside Eventora, so it is recorded here like any other payment and counts once the vendor confirms it.

| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/bookings/{id}/payments` | party | List / record `{amount, kind, method, reference?, note?}` (201). A customer's record waits for the vendor (RECORDED); a vendor's is CONFIRMED at once. Overpayment is refused (409 `OVERPAYMENT`). A booking can have up to 100 payment records that count (refunds and rejected records don't): one more gives 409 `PAYMENT_LIMIT`. A customer can have up to 20 records waiting for the vendor (409 `PAYMENTS_WAITING`), so they can't fill the booking before the vendor looks; the vendor's own records still go in | ✅ |
| POST | `/api/payments/{id}/confirm` · `/reject` | V | Confirm a payment the customer recorded, or mark it as not received | ✅ |
| POST | `/api/payments/{id}/refund` | V | Record a refund of a confirmed payment (201), never more than is left of it (409 `REFUND_TOO_LARGE`). One payment can be refunded in up to 20 parts (409 `REFUND_LIMIT`); the booking's 100 doesn't hold a refund back | ✅ |

## /api/messages and /api/notifications
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/bookings/{id}/messages` | party | The booking's message thread. Reading it marks the other party's messages as read. `body` is up to 2000 characters. Each side can send up to 500 messages in a booking (409 `MESSAGES_SENT_LIMIT`), so one side can't fill the thread for the other | ✅ |
| GET | `/api/notifications` | auth | My notifications, newest first (paged). `title` and `body` are written in the language of `Accept-Language` (Hindi for `hi`, else English). Notifications saved before message codes existed stay in English | ✅ |
| GET | `/api/notifications/unread-count` | auth | Badge count | ✅ |
| POST | `/api/notifications/{id}/read` · `/read-all` | auth | Mark one or all as read. Marking one returns it, in the language of `Accept-Language` | ✅ |

## Planning tools: budget, checklist, guests and RSVP

All of these are under `/api/events/{id}` and open to customers only. Any accepted member of the event can read them. Changes need OWNER or EDITOR (otherwise 403 `EVENT_READ_ONLY`) and an event that is still open (otherwise 409 `EVENT_CLOSED` once it is cancelled or completed). Someone who isn't a member gets 404. Each response carries `canEdit`, so the page knows whether to show edit buttons. The shapes are in `frontend/src/app/core/api/planning.models.ts`.

### Budget and expenses
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/PUT | `/api/events/{id}/budget` | member / OWNER,EDITOR | `{eventId, canEdit, categories, uncategorised, totals, alerts, bookings, expenses}`. Every figure is worked out on the server in rupees with two decimals.<br>PUT replaces the plan: `{totalBudget \| null, categories: [{id?, name, serviceCode?, allocated}]}`, at most 30 categories. Names must differ, and each service type can be tracked by one category only (400 `fields.categories[i].…`). A category left out is removed, and its expenses become uncategorised.<br>A booking counts in the category tracking its service type. Once agreed, it commits the agreed amount, or what was paid if that is more. Before that, it commits only money paid and not refunded, and shows an `estimate` (`QUOTE` or `PACKAGE`). `bookingId` and `bookingRef` go only to the customer who made the booking.<br>Alerts: `NO_TOTAL`, `OVER_BUDGET`, `NEAR_LIMIT` (90%), `ALLOCATION_EXCEEDS_TOTAL`, `CATEGORY_OVER` | ✅ |
| GET | `/api/events/{id}/budget/suggestion` | member | A sample split of the total by the usual shares for the event type: `{totalBudget, sample: true, rows}`. Nothing is saved, and it is not a quote. Amounts are rounded down to ₹100 and add up to the total exactly. They are null without a total | ✅ |
| GET | `/api/events/{id}/budget/export.csv` | member | The budget as a CSV file (UTF-8 with BOM, CRLF line ends, RFC 4180). A cell that starts with `= + - @`, their full-width forms (＝ ＋ － ＠), a tab or a line break gets a leading apostrophe, so a spreadsheet can't run it as a formula | ✅ |
| GET/POST | `/api/events/{id}/expenses` | member / OWNER,EDITOR | Costs paid outside Eventora: `{title, amount, paidAmount?, dueDate?, note?, categoryId?}` → the expense (201). `paidAmount` defaults to 0 and can't be more than `amount`. At most 500 per event (409 `EXPENSES_LIMIT`) | ✅ |
| PUT/DELETE | `/api/events/{id}/expenses/{expenseId}` | OWNER,EDITOR | Replace or delete an expense | ✅ |
| PUT | `/api/events/{id}/expenses/{expenseId}/paid-by` | OWNER,EDITOR | Record who paid: `{memberId \| null}`, an accepted member of the event or null to clear. Returns the expense with `paidBy` | ✅ |

### Checklist and calendar
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/events/{id}/tasks` | member / OWNER,EDITOR | `{eventId, canEdit, summary, tasks}`. Open tasks come first, by due date (none last), then by priority; done tasks follow. `overdue` uses India time. Add a task with `{title, note?, dueDate?, priority?, serviceCode?, done?}` (201). At most 300 tasks (409 `TASKS_LIMIT`) | ✅ |
| POST | `/api/events/{id}/tasks/suggested` | OWNER,EDITOR | Adds the usual tasks for the event type in the user's language: one "book" task per suggested service, plus the planning steps. Due dates count back from the event date (venues 90 days, other essential services 45, the rest 21). A title already on the list is skipped, so this can be run again. Returns `{added, checklist}` | ✅ |
| PUT/DELETE | `/api/events/{id}/tasks/{taskId}` | OWNER,EDITOR | Replace or delete a task | ✅ |
| PUT | `/api/events/{id}/tasks/{taskId}/done` | OWNER,EDITOR | `{done}` → the task, with `doneAt` | ✅ |
| GET | `/api/events/{id}/calendar.ics` | member | The event, its confirmed and completed bookings, and the open tasks with a due date (as all-day reminders that don't block time), in the language of the member who downloads it. Not cached | ✅ |

### Guests and the invitation
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/events/{id}/guests` | member / OWNER,EDITOR | `{eventId, canEdit, summary, guests}` / add `{name, phone?, email?, groupLabel?, partySize?}` → the guest (201). A phone may be typed as people write it. It is stored as digits with the country code, ready for a free `https://wa.me/<digits>` link, and Indian mobiles may leave out +91. `rsvpToken` goes only to members who can edit. At most 1,000 guests (409 `GUESTS_LIMIT`), party size 1–50 | ✅ |
| GET | `/api/events/{id}/guests/summary` | member | Parties invited, pending, attending and declined; people invited, expected and awaiting; and attending people by diet | ✅ |
| POST | `/api/events/{id}/guests/bulk` | OWNER,EDITOR | `{guests: [...]}`, 1–200 at once. All or none: an error names the line as `guests[i].field`. Returns the guest list (201) | ✅ |
| PUT/DELETE | `/api/events/{id}/guests/{guestId}` | OWNER,EDITOR | Replace or remove a guest. A party can't shrink below the number who said they will come | ✅ |
| POST | `/api/events/{id}/guests/{guestId}/new-link` | OWNER,EDITOR | A new private link; the old one stops working at once | ✅ |
| PUT | `/api/events/{id}/guests/{guestId}/rsvp` | OWNER,EDITOR | The host records a reply, for example after a phone call: `{response, attendeeCount?, dietary?, note?}`. `PENDING` clears it. Allowed after the RSVP deadline | ✅ |
| PUT | `/api/events/{id}/guests/{guestId}/invited` | OWNER,EDITOR | `{invited}`: marks the invitation as sent (the first time is kept) or not sent | ✅ |
| GET/PUT | `/api/events/{id}/invitation` | member / OWNER,EDITOR | The invitation text: `{title, templateCode: classic \| floral \| festive \| minimal, hostNames?, message?, venueText?, dressCode?, rsvpDeadline?, collectDietary}`. Until it is saved, `saved` is false and the fields are defaults from the event. The deadline can't be after the event | ✅ |

### Public RSVP page
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/rsvp/{token}` | public | What a guest sees through their private link: their name and party, their reply, the invitation, and the event's type, date, times and city. Never ids, the budget, bookings, other guests or the host's contact details. A malformed, unknown or replaced link gives 404 | ✅ |
| POST | `/api/rsvp/{token}` | public | Reply or change the reply: `{response: ATTENDING \| DECLINED, attendeeCount?, dietary?, note?}`. `attendeeCount` defaults to the party size. `dietary` is kept only if the invitation asks for it. Closed replies give 409 `RSVP_CLOSED` with `closedReason` on the page: `EVENT_CANCELLED`, `EVENT_COMPLETED`, `EVENT_PAST` or `DEADLINE_PASSED` (the deadline day itself is still open). The host gets one unread notification for new replies | ✅ |
| GET | `/api/rsvp/{token}/calendar.ics?lang=` | public | The event as a calendar file, described only by the invitation, with no bookings or tasks. The entry's UID is `rsvp-<32 hex characters>@eventora`, made from the link, so downloading it again updates the same entry. It shows neither the link nor the event's id | ✅ |

Each client address gets 120 views and 30 replies per 10 minutes (`eventora.rsvp.*`). After that comes 429 `TOO_MANY_REQUESTS` with `Retry-After`, so links can't practically be guessed. A link is 32 random bytes, base64url without padding (43 characters). It is kept as is, so the host can copy it again later.

Earlier drafts of this catalogue listed a public `/api/budgets/estimate`, a PDF export and a separate schedule. The sample split, the CSV and the calendar file replace them.

## /api/reviews
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/reviews` | C | `{bookingId, rating, title, body}`. Only the booking's customer, once, after it is COMPLETED (409 `REVIEW_NOT_ALLOWED`, 409 `ALREADY_REVIEWED`), so every review is verified. The vendor's rating is updated in the same transaction | ✅ |
| PUT | `/api/reviews/{id}/reply` | V (owner) | Add or replace the vendor's public reply (at most 1000 characters) | ✅ |
| POST | `/api/reviews/{id}/flag` | C, V | Report a review to the admins: `{ reason }`, 3–500 characters. 201. Each person can report a review once, ever (409 `ALREADY_REPORTED`), and not their own (409 `CANNOT_REPORT_OWN_REVIEW`); a hidden review answers 404. A published review becomes `FLAGGED` and stays shown until an admin decides | ✅ |

## /api/ai
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/ai/status` | auth | `{ state, chatEnabled, availableActions, dailyLimit, remainingToday, resetsAt }`: whether the model can answer now, and the customer's answers left today | ✅ |
| POST | `/api/ai/chat` | C | `{ message (1 to 1000 characters), eventId?, conversationId?, language?: en \| hi }`. A free question. Only the model answers it, so it is 503 while the model is off | ✅ |
| POST | `/api/ai/actions/{action}` | C (event member) | `plan-event`, `create-budget`, `find-vendors`, `suggest-themes`, `create-checklist` or `explain-budget`, with `{ eventId, conversationId?, note? (max 300), language? }`. Always answers: from the model when it can, otherwise from Eventora's own rules (`source: FALLBACK`) | ✅ |
| GET | `/api/ai/conversations` · `/{id}` | C (owner) | The customer's chats, newest first (the 50 newest are kept); one chat with its messages, oldest first. A chat's `event` is `null` once the customer is no longer a member of that event | ✅ |
| DELETE | `/api/ai/conversations/{id}` | C (owner) | Delete one of the customer's chats with its messages | ✅ |
| POST | `/api/ai/messages/{id}/apply` | C (event OWNER or EDITOR) | Add a `CHECKLIST` answer's items to its event's checklist, once, skipping titles already on it. Returns `{ added, message }` with `result.appliedAt` set | ✅ |

The model is Google Gemini on its free tier, called from the server only ([generateContent](https://ai.google.dev/api/generate-content) with [structured output](https://ai.google.dev/gemini-api/docs/structured-output)). It is optional: without `GEMINI_API_KEY` the assistant still works, with the quick tools' built-in answers. The page is `/app/assistant`, and the shapes are in `frontend/src/app/core/api/ai.models.ts`. In short:

- `state`:
  - `READY`: the model can answer;
  - `NOT_CONFIGURED`: no key is set on the server, or the daily limit is 0 (the admin setting `ai.dailyLimit`, or `EVENTORA_AI_DAILY_LIMIT=0` on the server);
  - `QUOTA_USED`: the customer's answers for today are used up, or Google's free-tier limit was reached. `resetsAt` says when it's back: India midnight, or the wait Google asked for (at most 15 minutes);
  - `UNAVAILABLE`: the last call to Google failed. The server leaves it alone for a minute (`cool-down`) and then tries again.

  `chatEnabled` is true only when `READY`. `availableActions` always lists all six quick tools, because each one has a built-in answer.
- What the model is sent: the event's type and group, date, city, guest count and budget, the services suggested for that event type, the customer's question or note, and the last 10 messages of the chat. For vendor picks, the candidates' business names and taglines. Never the event's title, and never a person's name, email, phone number or address. Email addresses and phone numbers (any run of 10 or more digits, with spaces, dots, dashes, slashes, brackets, `+` or `00`, also in Devanagari digits) become `[email]` and `[phone]` first, in what the customer typed, the city and the vendors' names and taglines. The key goes in a header (`x-goog-api-key`), never in a URL or a log, and only over HTTPS: the server doesn't start with an `eventora.ai.base-url` that isn't `https` (plain `http` only to `localhost`).
- What comes back is checked before it is kept:
  - the model must answer in JSON that fits the tool's schema. A chat answer that doesn't is `502 AI_BAD_RESPONSE` and isn't saved; a quick tool uses its built-in answer instead;
  - the whole call has 20 seconds (`eventora.ai.timeout`), then `504 AI_TIMEOUT`, and an answer over 256 KB is dropped unread (`502 AI_BAD_RESPONSE`);
  - markdown, links, email addresses and phone numbers are removed, and lengths are capped. Customers reach vendors through Eventora;
  - Java owns the facts. Money in `BUDGET` and `BUDGET_EXPLANATION` comes from the budget service. `VENDORS` picks are real approved vendors in the event's city (`VendorCard`): the model only chooses among them and writes the reason. Service codes that aren't in the catalog are dropped, and plan and checklist timings are kept between today and the event.
- Limits:
  - the model's answers count: the admin setting `ai.dailyLimit` a customer a day (20 to start, India time). An answer that came too late or couldn't be used counts too, since Google did the work. A call Google refused or never got is given back;
  - the server waits for at most 3 model answers at once, and one per customer: `503 AI_BUSY` (`Retry-After: 10`) when 3 are waiting, and `429 AI_IN_PROGRESS` (`Retry-After: 5`) while the customer's last question is still being answered. Nobody queues, and a quick tool gives its built-in answer instead;
  - 60 chat messages and quick tools a customer in 10 minutes, with or without the model (`429 TOO_MANY_REQUESTS` with `Retry-After`);
  - a chat holds up to 100 messages (`409 AI_CONVERSATION_FULL`). A new chat starts fresh;
  - a customer keeps their 50 newest chats: starting another deletes the oldest;
  - every endpoint reads the account again, so a suspended customer gets `403 ACCOUNT_SUSPENDED` at once;
  - a chat stays with the event it started with: another `eventId` is `400` with `fields.eventId`.
- Chat and quick tools both return `{ conversation, question, answer, status }`. The `answer` is `{ id, role, content, action, result, source: AI | FALLBACK, createdAt }`, and `result.kind` is one of `PLAN`, `BUDGET`, `VENDORS`, `THEMES`, `CHECKLIST` or `BUDGET_EXPLANATION`.
- Error codes:
  - `AI_NOT_CONFIGURED` (503): chat while the model is off;
  - `AI_UNAVAILABLE` (503, with `Retry-After`);
  - `AI_QUOTA_EXCEEDED` (429, with `Retry-After`);
  - `AI_BAD_RESPONSE` (502);
  - `AI_TIMEOUT` (504);
  - `AI_BUSY` (503, with `Retry-After`);
  - `AI_IN_PROGRESS` (429, with `Retry-After`);
  - `AI_CONVERSATION_FULL` (409);
  - `AI_ALREADY_APPLIED` (409);
  - `AI_ACTION_UNAVAILABLE` (503) is known to the page but never sent, since every quick tool has a built-in answer.

  After a 429 or any 5xx, the page asks for `/status` again, and keeps the question in the box.

## /api/complaints
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/complaints` | C · V | Raise a complaint: `{ bookingId, subject, description }` → the complaint (201). `bookingId` is optional and must be one of the user's own bookings (404 otherwise). At most `complaints.maxOpen` open at once (409 `COMPLAINT_LIMIT`) | ✅ |
| GET | `/api/complaints/mine?page=&size=` | C · V | The user's own complaints, newest first, with the admin's reply | ✅ |

The pages are `/app/complaints` and `/vendor/complaints`, linked from the sidebar. "Report a problem with this booking" on each booking page opens the form with `?booking=` chosen. On a server without these endpoints, the page shows "Complaints aren't available on this server yet" and sends nothing. The shapes are in `frontend/src/app/core/api/complaints.models.ts`. In short:

- `subject` is at most 120 characters. `description` is 10–2000 characters. Both are trimmed.
- Rows are `{ id, subject, description, status: OPEN | IN_REVIEW | RESOLVED | CLOSED, bookingId, bookingRef, otherPartyName, resolution, createdAt, updatedAt }`.
  - `otherPartyName` is the vendor's business name for a customer, and the customer's name for a vendor.
  - `resolution` is what the admin wrote when resolving or closing it.
- The list uses the usual page envelope (`size` 10).
- One account can have at most `complaints.maxOpen` complaints (a setting, 5 to start) that are OPEN or IN_REVIEW. One more gives 409 `COMPLAINT_LIMIT`.
- When an admin resolves or closes a complaint, the person who raised it gets a `COMPLAINT_UPDATED` notification with the admin's note.

## /api/admin
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/admin/stats` | A | Platform counts: users by role, vendors by verification status, categories | ✅ |
| GET | `/api/admin/users?q=&role=&status=&page=&size=` | A | Users of every role, with search | ✅ |
| PATCH | `/api/admin/users/{id}/status` | A | Suspend or reactivate: `{ status: ACTIVE \| SUSPENDED, reason }` (logged) | ✅ |
| GET | `/api/admin/vendors?status=&q=&page=&size=` | A | Verification queue. No `status` means all | ✅ |
| GET | `/api/admin/vendors/{id}` | A | Full vendor profile, bookings by status and its audit history | ✅ |
| POST | `/api/admin/vendors/{id}/approve` · `/reject` · `/suspend` · `/reinstate` | A | Verification actions: `{ reason }` (logged). The vendor gets a `VENDOR_STATUS_CHANGED` notification | ✅ |
| GET · POST | `/api/admin/categories/events` · `/vendors` | A | List and create categories | ✅ |
| PUT · DELETE | `/api/admin/categories/events/{id}` · `/vendors/{id}` | A | Edit, or delete when unused | ✅ |
| GET | `/api/admin/bookings?status=&q=&page=&size=` | A | All bookings, read only | ✅ |
| GET | `/api/admin/payments?status=&method=&page=&size=` | A | Payment records and totals, read only | ✅ |
| GET | `/api/admin/reviews?status=&q=&page=&size=` | A | Reviews, reported first | ✅ |
| PATCH | `/api/admin/reviews/{id}/status` | A | Hide or publish: `{ status: HIDDEN \| PUBLISHED, note }` (logged) | ✅ |
| GET | `/api/admin/complaints?status=&q=&page=&size=` | A | Complaints from customers and vendors | ✅ |
| PATCH | `/api/admin/complaints/{id}` | A | `{ action: TAKE \| RESOLVE \| CLOSE \| REOPEN, note }` (logged) | ✅ |
| GET | `/api/admin/reports/{signups \| bookings \| revenue \| categories \| cities}?months=&excludeDemo=` | A | Report data for the charts | ✅ |
| GET · PUT | `/api/admin/settings` | A | Platform settings: `PUT { values: { key: value } }` with only the changed keys (logged) | ✅ |
| GET | `/api/admin/activity-logs?action=&targetType=&page=&size=` | A | Audit log, newest first | ✅ |

The pages are `/admin/*`, linked from the admin sidebar and the overview. On a server without an endpoint, its page shows "This admin tool isn't available on this server yet" and changes nothing. The shapes are in `frontend/src/app/core/api/admin.models.ts`. In short:

- Lists use the usual page envelope `{ items, page, size, totalItems, totalPages }` (zero-based `page`, `size` 20). `q` is trimmed and at most 100 characters. Payments add `totals: { confirmed, refunded, awaitingConfirmation }`.
  - `q` matches users by name, email, phone or business name; vendors by business name, owner name, email or city; bookings by reference, customer name or email, business name or event title; complaints by subject, description, or the name or email of who raised it; reviews by title, text, business name, the customer's name or email, or the booking reference.
- Every row that can be acted on carries `actions`, the actions the server allows right now. The page shows only those buttons.
  - Vendors: `APPROVE`, `REJECT`, `SUSPEND`, `REINSTATE`.
  - Complaints: `TAKE`, `RESOLVE`, `CLOSE`, `REOPEN`.
- Vendors: a pending vendor can be approved or rejected, a rejected one approved later, an approved one suspended and a suspended one reinstated. Any other move gives 409 `INVALID_VERIFICATION_TRANSITION`. Only approved vendors are in the marketplace. The vendor's notification carries the reason.
- Complaints: `TAKE` assigns the complaint to the caller, also from another admin. `RESOLVE` needs a note, which becomes the resolution. `CLOSE` takes an optional one. `REOPEN` clears the assignment and the resolution, and makes it OPEN again.
- Users: suspending ends all of the account's sign-ins at once, and its access token is refused from the next request (403 `ACCOUNT_SUSPENDED`). A suspended vendor is hidden from customers like an unlisted one: the profile and its packages answer 404 and are left out of search, the home page, favourites and comparisons, shortlists show it as not available, and it can't get new requests. An admin can't change their own account (409 `CANNOT_CHANGE_SELF`). Setting the status an account already has changes nothing and isn't logged.
- Categories: the code can't change once created (400 `fields.code`). A category in use (events of that type, or vendors offering that service) can't be deleted (409 `CATEGORY_IN_USE`); `active: false` hides it from the catalogue instead. Deleting a service category takes it out of the event types that suggested it.
- Reports: `months` is 1–24 (default 6), counted in India time.
- Reasons and notes are 3–500 characters.
  - Required for rejecting or suspending a vendor, suspending a user, hiding a review and resolving a complaint.
  - Optional (`null`) otherwise.
- Reviews: each row carries `reportCount` and `lastReportReason` (open reports only, from `POST /api/reviews/{id}/flag`), `verified` (the booking is COMPLETED) and the vendor's reply.
  - `FLAGGED` reviews are still shown and counted in the vendor's rating until an admin decides. `HIDDEN` ones are not shown and not counted.
  - Either answer resolves the open reports: publishing keeps the review, hiding takes it down (with a note). The vendor's rating and review count are worked out again in the same transaction.
  - Setting the status a review already has gives 409 `INVALID_REVIEW_STATUS`. `FLAGGED` can't be set by hand (400 `fields.status`).
- Rows from demo data carry `demo: true` and are labelled on screen.
  - Reports accept `excludeDemo=true`. The page sends it by default, so reports count real activity unless the admin includes sample data.
  - Each report returns `demoRows`, the number of sample rows counted in it. It is 0 when `excludeDemo=true`.
- Revenue reports and payment totals are amounts recorded in Eventora. No money moves through the app. A payment counts in the month it was confirmed, as in the vendor's earnings.
- Settings are `{ key, value (string), type: BOOLEAN | NUMBER | TEXT, description, min, max, maxLength, updatedAt, updatedBy }`.
  - The backend decides which keys exist; the page edits whatever it returns. `description` is in the language of `Accept-Language`.
  - The keys: `registration.customersOpen` and `registration.vendorsOpen` (BOOLEAN, `true`: new sign-ups of that kind are open; existing accounts aren't affected), `complaints.maxOpen` (NUMBER 1–20, `5`), and `ai.dailyLimit` (NUMBER 0–200, `20`: the AI assistant's model answers per customer per day, India time; 0 turns the model off, and the quick tools still answer). A change to `ai.dailyLimit` applies at once to [`/api/ai`](#apiai). A server started with `EVENTORA_AI_DAILY_LIMIT=0` keeps the model off whatever the setting says.
  - `SETTING_INVALID` names each refused key in `fields`, keyed by the setting key. `values.<key>` is accepted too.
- Every change writes an activity-log row `{ admin, action, targetType, targetId, targetLabel, details, ipAddress, createdAt }`.
  - Action codes: `VENDOR_APPROVED`, `VENDOR_REJECTED`, `VENDOR_SUSPENDED`, `VENDOR_REINSTATED`, `USER_SUSPENDED`, `USER_REACTIVATED`, `CATEGORY_CREATED`, `CATEGORY_UPDATED`, `CATEGORY_DELETED`, `REVIEW_HIDDEN`, `REVIEW_PUBLISHED`, `COMPLAINT_TAKEN`, `COMPLAINT_RESOLVED`, `COMPLAINT_CLOSED`, `COMPLAINT_REOPENED`, `SETTINGS_UPDATED`.
  - Target types: `VENDOR`, `USER`, `CATEGORY`, `REVIEW`, `COMPLAINT`, `SETTING`.
  - `details` is a flat object. The page labels `reason`, `from`, `to`, `changes`, `keys`, `status`, `note`, `resolution`, `name` and `code`, and shows any other key by its raw name.
- Error codes:
  - `INVALID_VERIFICATION_TRANSITION` (409)
  - `CANNOT_CHANGE_SELF` (409)
  - `CATEGORY_CODE_TAKEN` (409)
  - `CATEGORY_IN_USE` (409)
  - `INVALID_REVIEW_STATUS` (409)
  - `INVALID_COMPLAINT_TRANSITION` (409)
  - `SETTING_UNKNOWN` (400)
  - `SETTING_INVALID` (400)
  - `CONCURRENT_UPDATE` (409)
  - `NOT_FOUND` (404)
- After a 409, the page offers a refresh.
