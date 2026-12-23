# Eventora — UI Page List

Routes are Angular routes, and each feature area is lazy-loaded.

**Status column:** ✅ = built and tested · 🚧 = built, waiting for its backend or a live check · `P2`… = planned phase.

## Public

| Route | Page | Notes | Status |
|---|---|---|---|
| `/` | Homepage | Navbar, hero with event search, event categories, trending events, featured vendors, budget-friendly packages, how it works, AI assistant intro, sample stories, FAQ, footer | ✅ P1 |
| `/login` | Login | Email + password; afterwards the user lands on the dashboard for their role | ✅ P1 |
| `/register` | Register | Customer / Vendor toggle. Vendors also give a business name, city and primary category | ✅ P1 |
| `/vendors` | Vendor marketplace | Filters for keyword, city, service, event type, budget, guests and rating, five sort orders, removable filter chips. The search lives in the URL. Map toggle comes with maps in Phase 8 | ✅ P2 |
| `/vendors/:slug` | Vendor profile | About, service areas, policies, services and packages with compare and save buttons, busy days, and a "Request booking" button (Phase 3). Gallery and reviews come in Phase 5 | ✅ P2 |
| `/vendors/:slug/book` | Request a booking | Customers only: pick an event, a package and times; guest limits, blocked days and clashes with confirmed bookings are shown before sending | ✅ P3 |
| `/compare` | Package comparison | Up to 3 packages side by side, with differences highlighted and an "only differences" switch. Shareable `?ids=` links; picks kept in a compare tray | ✅ P2 |
| `/events/:code` | Event type guide | Suggested services linking to vendors, a sample budget split (labelled as an estimate), vendors for the event, checklist preview (coming in Phase 4) | ✅ P2 |
| `/rsvp/:token` | Guest invitation and RSVP | Guest-facing page with no login; the private link is the key. Shows the reply the server saved | 🚧 P4 |
| `/join/:token` | Collaboration invite | Event, organiser and role from a private link. Signed out: sign in or register and come back to the link. Customers join or decline; a different account or a vendor account is told why and can switch. Hidden from search engines and referrers | 🚧 P8 |
| `**` | Not found | | ✅ P1 |

## Customer (`/app`, role CUSTOMER)

| Route | Page | Status |
|---|---|---|
| `/app` | Dashboard overview: events, bookings, expenses, pending activities | ✅ P1 (shell) |
| `/app/events`, `/app/events/new`, `/app/events/:id`, `/app/events/:id/edit` | Events list, create and edit, and the event overview (bookings for the event, totals, days to go, planning tabs) | ✅ P3 |
| `/app/bookings`, `/app/bookings/:id` | Booking history and detail: quotation, messages, payments (with **Pay by UPI**, a link and a QR code, when the vendor has a UPI ID), timeline; a review form once a booking is completed (🚧 P5); a "Report a problem" link (🚧 P7) | ✅ P3 |
| `/app/favourites` | Favourite vendors, newest first, with remove | ✅ P2 |
| `/app/events/:id/budget` | Budget plan, spending by category, alerts, expenses, CSV export | 🚧 P4 |
| `/app/events/:id/checklist` | Tasks, suggested tasks for the event type, progress, and `.ics` calendar export | 🚧 P4 |
| `/app/events/:id/guests` | Guests, RSVP summary, private links shared through free `wa.me` links | 🚧 P4 |
| `/app/events/:id/invitation` | Invitation template, wording and RSVP deadline, with a live preview | 🚧 P4 |
| `/app/events/:id/team` | Plan together: invite people as editors or viewers through a private link (copy, WhatsApp, email), change roles, remove or leave; a shared shortlist of vendors and packages with likes, top picks, compare and book links; who paid each expense and an even split saying who pays whom | 🚧 P8 |
| `/app/messages` | Messages inbox across all the customer's bookings (same page as the vendor's) | ✅ P5 |
| `/app/assistant` | AI Event Assistant with quick actions (shows "not available on this server yet" until `/api/ai` exists) | 🚧 P6 |
| `/app/complaints` | Help & complaints: report a problem, optionally about one booking, and read the admin's reply | 🚧 P7 |
| (header) | Notifications: a bell with the unread count and the latest notifications, in the dashboard header | ✅ P3 |
| `/account` | Profile and language settings, the notification emails switch (all roles), and a vendor's UPI ID for payments | ✅ P1 |

## Vendor (`/vendor`, role VENDOR)

| Route | Page | Status |
|---|---|---|
| `/vendor` | Dashboard overview: verification status, enquiries, bookings, earnings | ✅ P1 (shell) |
| `/vendor/bookings`, `/vendor/bookings/:id` | Booking inbox: accept, reject, send quotation, confirm, complete | ✅ P3 |
| `/vendor/messages` | Messages inbox: every booking conversation, unread first, search, two panes on large screens | ✅ P5 |
| `/vendor/calendar` | Month calendar: booked and blocked days, block a day with a private note, upcoming confirmed bookings | 🚧 P5 (read-only until the backend) |
| `/vendor/profile` | Business profile, categories, cities served, private contact details, links, verification status | 🚧 P5 (read-only until the backend) |
| `/vendor/photos` | Photo gallery: upload queue with progress, captions, cover photo, delete | 🚧 P5 |
| `/vendor/services` | Services and packages: add, edit, pause, delete, with "Pause instead" when in use | 🚧 P5 (read-only until the backend) |
| `/vendor/earnings` | Booked value against received by month, KPI tiles, booking pipeline, year switcher | 🚧 P5 |
| `/vendor/reviews` | Review summary and list, with replies | 🚧 P5 |
| `/vendor/complaints` | Help & complaints (same page as the customer's) | 🚧 P7 |

## Admin (`/admin`, role ADMIN)

| Route | Page | Status |
|---|---|---|
| `/admin` | Platform overview: live counts and a shortcut to every admin tool | ✅ P7 |
| `/admin/users` | Users of every role: search, role and status filters, suspend or reactivate with a reason | 🚧 P7 |
| `/admin/vendors`, `/admin/vendors/:id` | Vendor verification queue and vendor detail (profile, bookings by status, audit history): approve, reject, suspend, reinstate | 🚧 P7 |
| `/admin/categories` | Event and vendor categories: add, edit, delete when unused | 🚧 P7 |
| `/admin/bookings`, `/admin/payments` | Read-only oversight, with payment totals | 🚧 P7 |
| `/admin/reviews`, `/admin/complaints` | Moderation: hide or publish reviews (reported first); take, resolve, close or reopen complaints | 🚧 P7 |
| `/admin/reports` | Sign-ups, bookings, amounts recorded, categories and cities over 3, 6 or 12 months, as CSS and SVG charts; sample data left out by default | 🚧 P7 |
| `/admin/settings`, `/admin/activity` | Platform settings and the audit log | 🚧 P7 |

## Shared UI building blocks

- **Layout:** navbar with a mobile drawer, footer, dashboard shell (sidebar + topbar, collapsible on mobile).
- **Language:** language switcher (English / हिन्दी).
- **Cards:** event category card, vendor card, package card, and a DEMO badge.
- **Loading and empty states:** skeleton loaders, empty state, error state with retry.
- **Motion:** scroll-reveal directive (IntersectionObserver and the Web Animations API, off for reduced motion) and an animated counter directive.
- **Forms:** form field with accessible error text, password visibility toggle.
- **Future phases:** modal/dialog, toast notifications, date picker, charts wrapper, map wrapper.
