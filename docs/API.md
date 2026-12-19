# Eventora — REST API Catalogue

- Base path is `/api`.
- Live documentation: Swagger UI at `http://localhost:8080/swagger-ui.html`.

**Access column:** `public` · `auth` = any logged-in user · `C` customer · `V` vendor · `A` admin · `member` = OWNER/EDITOR/VIEWER of the event (writes need OWNER or EDITOR).

**Status column:** ✅ = implemented · `P2`… = planned phase.

The response envelope and error format are described in [ARCHITECTURE.md](ARCHITECTURE.md#api-conventions).

## /api/auth
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/auth/register` | public | Register a customer, or a vendor with a business name, city and primary category. Returns a JWT | ✅ |
| POST | `/api/auth/login` | public | Email + password → JWT and user summary | ✅ |
| GET | `/api/auth/me` | auth | Current user from the token | ✅ |

## /api/users
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/users/me` | auth | Full profile (customer or vendor details included) | ✅ |
| PATCH | `/api/users/me` | auth | Update name, phone, city, preferred language | ✅ |
| PUT | `/api/users/me/password` | auth | Change password | P9 |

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
| GET | `/api/vendors/{slug}` | public | Vendor detail: profile, categories, service areas, active services with packages (cheapest first), cancellation policy and rating summary. The slug ignores case. Phone, email and address are **not** returned; customers reach vendors through a booking request (P3). Gallery media arrive in P5 | ✅ |
| GET | `/api/vendors/{slug}/reviews` | public | Paged reviews, with verified first | P5 |
| GET | `/api/vendors/{slug}/availability?from&to` | public | Busy and blocked dates for the date picker | P3 |
| GET | `/api/vendors/map?bbox=` | public | Vendor pins inside a map area | P8 |
| GET | `/api/vendors/me` | V | Own business profile and verification status | ✅ |
| PUT | `/api/vendors/me` | V | Update the business profile | P5 |
| PUT | `/api/vendors/me/categories` · `/service-areas` | V | Set categories and areas | P5 |
| POST/DELETE | `/api/vendors/me/media` | V | Upload or remove photos (validated) | P5 |
| GET | `/api/vendors/me/stats` | V | Bookings, earnings, rating trend | P5 |

## /api/services and /api/packages
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/services` | V | List or create own services | P5 |
| PUT/DELETE | `/api/services/{id}` | V (owner) | Update or deactivate | P5 |
| GET/POST | `/api/services/{id}/packages` | V (owner) | Packages for a service | P5 |
| PUT/DELETE | `/api/packages/{id}` | V (owner) | Update or deactivate a package | P5 |
| GET | `/api/packages/compare?ids=1,2,3` | public | Side-by-side data for 1–3 distinct packages, in the order asked. Each item includes its vendor card, service and category. The cancellation policy falls back to the vendor's. Unknown packages, inactive packages and packages of unapproved vendors give 404 | ✅ |

## /api/favourites
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/favourites` | C | My favourite vendors, newest first: `{vendor, savedAt}`. Vendors that are no longer approved are left out | ✅ |
| PUT/DELETE | `/api/favourites/{slug}` | C | Add or remove a vendor, returning `{slug, favourite}`. Both are idempotent. Only approved vendors can be added. Removing always works. At most 200 favourites (409 `FAVOURITES_LIMIT`) | ✅ |

## /api/events
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/events` | C | My events, including shared ones / create an event | P3 |
| GET/PUT/DELETE | `/api/events/{id}` | member / OWNER,EDITOR / OWNER | Read, update or delete | P3 |
| GET | `/api/events/{id}/overview` | member | Dashboard summary: bookings, budget, tasks, RSVPs | P3 |
| GET/POST | `/api/events/{id}/members` | member / OWNER | Collaborators / invite by email | P8 |
| PATCH/DELETE | `/api/events/{id}/members/{memberId}` | OWNER | Change a role or remove a member | P8 |
| POST | `/api/events/invites/{token}/accept` | auth | Accept a collaboration invite | P8 |
| GET/POST | `/api/events/{id}/shortlist` · `/shortlist/{itemId}/vote` | member | Shared shortlist and voting | P8 |
| GET | `/api/events/{id}/calendar.ics` | member | Calendar export | P4 |

## /api/bookings
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/bookings` | C (event OWNER or EDITOR) | Booking request or quotation enquiry → REQUESTED | P3 |
| GET | `/api/bookings` | C / V | My bookings: the customer sees their own, the vendor sees requests sent to them. Filter by `?status=` | P3 |
| GET | `/api/bookings/{id}` | party | Detail: quotations, history, payments | P3 |
| POST | `/api/bookings/{id}/accept` | V | REQUESTED → ACCEPTED at the package price (checks availability) | P3 |
| POST | `/api/bookings/{id}/reject` | V | REQUESTED → REJECTED | P3 |
| POST | `/api/bookings/{id}/confirm` | V | ACCEPTED → CONFIRMED (locks the slot; conflict → 409) | P3 |
| POST | `/api/bookings/{id}/complete` | V | CONFIRMED → COMPLETED (after the event date) | P3 |
| POST | `/api/bookings/{id}/cancel` | party | → CANCELLED, with a reason (rules in BOOKING_WORKFLOW.md) | P3 |
| GET | `/api/bookings/{id}/history` | party | Status audit trail | P3 |

## /api/quotations
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/bookings/{id}/quotations` | V | Send or revise a quotation → QUOTATION_SENT (the previous version is SUPERSEDED) | P3 |
| GET | `/api/bookings/{id}/quotations` | party | All versions | P3 |
| POST | `/api/quotations/{id}/accept` | C | Accept → booking ACCEPTED, agreed amount fixed | P3 |
| POST | `/api/quotations/{id}/decline` | C | Decline → booking REJECTED, unless the vendor revises | P3 |

## /api/payments
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/bookings/{id}/payments` | party | List / record a simulated payment. The payment status is recalculated | P3 |
| POST | `/api/payments/{id}/refund` | V | Record a refund | P3 |

## /api/messages and /api/notifications
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/bookings/{id}/messages` | party | Booking enquiry thread | P3 |
| GET | `/api/notifications` | auth | My notifications (paged) | P3 |
| GET | `/api/notifications/unread-count` | auth | Badge count | P3 |
| POST | `/api/notifications/{id}/read` · `/read-all` | auth | Mark one or all as read | P3 |

## /api/budgets and /api/expenses
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/budgets/estimate` | public | Estimate from category, city, guests, duration and services. Uses sample estimates, clearly labelled | P4 |
| GET/PUT | `/api/events/{id}/budget` | member / OWNER,EDITOR | Budget and category allocation | P4 |
| GET | `/api/events/{id}/budget/summary` | member | Allocated, remaining, per-guest, planned vs actual, paid vs pending, alerts, cheaper alternatives | P4 |
| GET | `/api/events/{id}/budget/export?format=csv\|pdf` | member | Export | P4 |
| GET/POST | `/api/events/{id}/expenses` | member / OWNER,EDITOR | Expenses | P4 |
| PUT/DELETE | `/api/expenses/{id}` | OWNER,EDITOR | Update or delete | P4 |

## /api/tasks and schedule
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/events/{id}/tasks` | member / OWNER,EDITOR | Checklist | P4 |
| POST | `/api/events/{id}/tasks/generate` | OWNER,EDITOR | Generate from the category template and event date | P4 |
| PUT/PATCH/DELETE | `/api/tasks/{id}` | OWNER,EDITOR (assignee may change status) | Update | P4 |
| GET/POST | `/api/events/{id}/schedule` | member / OWNER,EDITOR | Schedule items | P4 |

## /api/guests and /api/invitations
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET/POST | `/api/events/{id}/guests` | member / OWNER,EDITOR | Guest list, add or import | P4 |
| PUT/DELETE | `/api/guests/{id}` | OWNER,EDITOR | Update or remove | P4 |
| GET | `/api/events/{id}/rsvp-summary` | member | Invited, confirmed, declined, awaiting, headcount | P4 |
| GET/POST/PUT | `/api/events/{id}/invitations` | member / OWNER,EDITOR | Invitation builder | P4 |
| GET | `/api/invitations/public/{token}` | public | Public invitation view | P4 |
| POST | `/api/invitations/public/{token}/rsvp` | public | Submit an RSVP (rate limited) | P4 |

## /api/reviews
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| POST | `/api/bookings/{id}/review` | C | Only when the booking is COMPLETED. Saved as verified | P5 |
| POST | `/api/reviews/{id}/reply` | V (owner) | Vendor reply | P5 |
| POST | `/api/reviews/{id}/flag` | auth | Report a review | P7 |

## /api/ai
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/ai/status` | auth | Whether AI is configured and available, and the remaining daily quota | P6 |
| POST | `/api/ai/chat` | C | Free-form question (with optional `eventId`) | P6 |
| POST | `/api/ai/actions/{action}` | C | `plan-event`, `create-budget`, `find-vendors`, `suggest-themes`, `create-checklist`, `explain-budget`. Returns validated structured JSON | P6 |
| GET | `/api/ai/conversations` · `/{id}` | C | History | P6 |

## /api/admin
| Method | Path | Access | Purpose | Status |
|---|---|---|---|---|
| GET | `/api/admin/stats` | A | Platform counts: users by role, vendors by verification status, categories | ✅ |
| GET | `/api/admin/users` | A | Customers and vendors, with search | P7 |
| PATCH | `/api/admin/users/{id}/status` | A | Suspend or reactivate | P7 |
| GET | `/api/admin/vendors?status=PENDING` | A | Verification queue | P7 |
| POST | `/api/admin/vendors/{id}/approve` · `/reject` · `/suspend` | A | Verification actions (logged) | P7 |
| CRUD | `/api/admin/categories/events` · `/vendors` | A | Category management | P7 |
| GET | `/api/admin/bookings` · `/payments` · `/reviews` · `/complaints` | A | Oversight and moderation | P7 |
| GET | `/api/admin/reports/*` | A | Analytics series for ECharts | P7 |
| GET/PUT | `/api/admin/settings` | A | Platform settings | P7 |
| GET | `/api/admin/activity-logs` | A | Audit log | P7 |
