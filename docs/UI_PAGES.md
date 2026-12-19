# Eventora — UI Page List

Routes are Angular routes, and each feature area is lazy-loaded.

**Status column:** ✅ = built and tested · 🚧 = in progress · `P2`… = planned phase.

## Public

| Route | Page | Notes | Status |
|---|---|---|---|
| `/` | Homepage | Navbar, hero with event search, event categories, trending events, featured vendors, budget-friendly packages, how it works, AI assistant intro, sample stories, FAQ, footer | ✅ P1 |
| `/login` | Login | Email + password; afterwards the user lands on the dashboard for their role | ✅ P1 |
| `/register` | Register | Customer / Vendor toggle. Vendors also give a business name, city and primary category | ✅ P1 |
| `/vendors` | Vendor marketplace | Filters for keyword, city, service, event type, budget, guests and rating, five sort orders, removable filter chips. The search lives in the URL. Map toggle comes with maps in Phase 8 | ✅ P2 |
| `/vendors/:slug` | Vendor profile | About, service areas, policies, services and packages with compare and save buttons. Enquiry and booking come in Phase 3; gallery and reviews in Phase 5 | ✅ P2 |
| `/compare` | Package comparison | Up to 3 packages side by side, with differences highlighted and an "only differences" switch. Shareable `?ids=` links; picks kept in a compare tray | ✅ P2 |
| `/events/:code` | Event type guide | Suggested services linking to vendors, a sample budget split (labelled as an estimate), vendors for the event, checklist preview (coming in Phase 4) | ✅ P2 |
| `/i/:token` | Public invitation + RSVP | Guest-facing page with no login | P4 |
| `/join/:token` | Collaboration invite | Accept an invitation to an event | P8 |
| `**` | Not found | | ✅ P1 |

## Customer (`/app`, role CUSTOMER)

| Route | Page | Status |
|---|---|---|
| `/app` | Dashboard overview: events, bookings, expenses, pending activities | ✅ P1 (shell) |
| `/app/events`, `/app/events/new`, `/app/events/:id` | Events list, create/edit, event workspace | P3 |
| `/app/events/:id/bookings` | Bookings for the event | P3 |
| `/app/bookings`, `/app/bookings/:id` | Booking history and detail: quotation, messages, payments, timeline | P3 |
| `/app/favourites` | Favourite vendors, newest first, with remove | ✅ P2 |
| `/app/events/:id/budget` | Budget calculator, expenses, charts, export | P4 |
| `/app/events/:id/checklist` | Tasks and progress | P4 |
| `/app/events/:id/calendar` | Calendar and `.ics` export | P4 |
| `/app/events/:id/guests` | Guests and RSVP summary | P4 |
| `/app/events/:id/invitation` | Invitation builder and share links (wa.me) | P4 |
| `/app/events/:id/team` | Collaborators, shortlist, votes, shared expenses | P8 |
| `/app/assistant` | AI Event Assistant with quick actions | P6 |
| `/app/notifications` | Notifications | P3 |
| `/account` | Profile and language settings (all roles) | ✅ P1 |

## Vendor (`/vendor`, role VENDOR)

| Route | Page | Status |
|---|---|---|
| `/vendor` | Dashboard overview: verification status, enquiries, bookings, earnings | ✅ P1 (shell) |
| `/vendor/bookings`, `/vendor/bookings/:id` | Booking inbox: accept, reject, send quotation, confirm, complete | P3 |
| `/vendor/profile` | Business profile, categories, service areas, location | P5 |
| `/vendor/media` | Photos and portfolio | P5 |
| `/vendor/services` | Services and packages | P5 |
| `/vendor/availability` | Availability calendar | P5 |
| `/vendor/earnings` | Payments and earnings | P5 |
| `/vendor/reviews` | Reviews and replies | P5 |
| `/vendor/messages` | Enquiry threads | P3 |

## Admin (`/admin`, role ADMIN)

| Route | Page | Status |
|---|---|---|
| `/admin` | Platform overview (live counts) | ✅ P1 (shell) |
| `/admin/vendors` | Vendor verification queue and management | P7 |
| `/admin/customers` | Customer management | P7 |
| `/admin/categories` | Event and vendor categories | P7 |
| `/admin/bookings`, `/admin/payments` | Oversight | P7 |
| `/admin/reviews`, `/admin/complaints` | Moderation | P7 |
| `/admin/reports` | Analytics (ECharts) | P7 |
| `/admin/settings`, `/admin/activity` | Settings and audit log | P7 |

## Shared UI building blocks

- **Layout:** navbar with a mobile drawer, footer, dashboard shell (sidebar + topbar, collapsible on mobile).
- **Language:** language switcher (English / हिन्दी).
- **Cards:** event category card, vendor card, package card, and a DEMO badge.
- **Loading and empty states:** skeleton loaders, empty state, error state with retry.
- **Motion:** scroll-reveal directive (GSAP, off for reduced motion) and an animated counter directive.
- **Forms:** form field with accessible error text, password visibility toggle.
- **Future phases:** modal/dialog, toast notifications, date picker, charts wrapper, map wrapper.
