# Eventora — Database Design (PostgreSQL)

## Conventions

- Table names are snake_case and plural.
- Primary keys are `id BIGINT GENERATED ALWAYS AS IDENTITY`.
- Public links never expose numeric ids. They use random tokens or slugs, such as invitation tokens and vendor slugs.
- Audit fields on every mutable table: `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` and `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. JPA updates `updated_at`.
- Money uses `NUMERIC(12,2)`, mapped to `BigDecimal` in Java. Currency is INR by default.
- Enums are stored as `VARCHAR`, with a `CHECK` constraint listing the allowed values.
- Demo rows carry `is_demo BOOLEAN NOT NULL DEFAULT false`, and the UI shows a **DEMO** badge for them.
- Foreign keys use `ON DELETE CASCADE` only when the child row means nothing without its parent, for example an event and its tasks. Everything else uses `RESTRICT`.
- The schema is owned by Flyway (`V<n>__*.sql`). Hibernate runs with `ddl-auto=validate`.

**Phase column:** ✅ = created (the migration is named, for example V6) · `P2` … `P8` = planned phase.

## Entities

### Identity

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 1 | `users` (User) | email, password_hash, full_name, phone, role (CUSTOMER/VENDOR/ADMIN), status (ACTIVE/SUSPENDED), preferred_language (en/hi), last_login_at, is_demo, email_notifications (V10), password_changed_at (V17: access tokens issued before it are refused) | `UNIQUE(lower(email))`, `CHECK role`, `CHECK status`, `ck_users_password_changed_at_second` (whole seconds, as a token's time is) | ✅ |
| 2 | `customer_profiles` (CustomerProfile) | user_id → users, city, avatar_url | `UNIQUE(user_id)` (1:1) | ✅ |
| 3 | `vendor_profiles` (VendorProfile) | user_id → users, business_name, slug, tagline, description, city, address, latitude, longitude, phone, email, website, instagram, years_in_business, starting_price, verification_status (PENDING/APPROVED/REJECTED/SUSPENDED), verified_at, featured, rating_avg, review_count, cover_image_url, logo_url, cancellation_policy, upi_id (V11), location_precision (EXACT/AREA, default AREA), geocoded_at, geocode_query_hash (V15, the map location: [MAPS.md](MAPS.md)), is_demo, version | `UNIQUE(user_id)`, `UNIQUE(slug)`, index on (verification_status, city).<br>`ck_vendor_profiles_upi_id`: a UPI ID is `name@handle` in lower case. `ck_vendor_profiles_upi_not_demo`: demo profiles have none.<br>V15: `ck_vendor_profiles_location_precision`; `ck_vendor_profiles_geocode_query_hash` (64 hex characters, the SHA-256 of the address and city looked up); `ck_vendor_profiles_geocoded`: a looked-up address has its time; `ck_vendor_profiles_coordinates`: latitude and longitude come together | ✅ |

### Catalogue

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 4 | `event_categories` (EventCategory) | code, group_code (PERSONAL/WEDDING/COLLEGE/TRADITIONAL/CORPORATE/CUSTOM), name, description, icon, image_url, trending, sort_order, active | `UNIQUE(code)` | ✅ |
| 5 | `vendor_categories` (VendorCategory) | code, name, description, icon, image_url, sort_order, active | `UNIQUE(code)` | ✅ |
| — | `event_category_services` (join) | event_category_id, vendor_category_id, essential, default_budget_percent | PK(event_category_id, vendor_category_id). Holds the suggested services and budget split for each event type | ✅ |
| — | `checklist_templates` | event_category_id, title_key, days_before_event, priority, vendor_category_id | index(event_category_id) | P4 |

### Marketplace

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| — | `vendor_profile_categories` (join, M:N) | vendor_profile_id, vendor_category_id, primary_category | PK(vendor, category) | ✅ |
| — | `vendor_service_areas` | vendor_profile_id, city | `UNIQUE(vendor_profile_id, lower(city))` | ✅ |
| 8 | `services` (Service, Java `ServiceOffering`) | vendor_profile_id, vendor_category_id, title, description, active | index(vendor_profile_id) | ✅ |
| 9 | `service_packages` (ServicePackage) | service_id, name, description, price, price_unit (FIXED/PER_GUEST/PER_HOUR/PER_DAY), min_guests, max_guests, duration_hours, inclusions TEXT[], extra_charges, cancellation_policy, active, is_demo | `CHECK price >= 0`, `CHECK min_guests <= max_guests`, index(price) | ✅ |
| — | `vendor_media` (VendorMedia, V12) | vendor_profile_id, storage_key, content_type (image/jpeg, image/png or image/webp, read from the file's first bytes), size_bytes, width, height, sha256 (the ETag of `GET /api/media/{id}`), caption, is_cover | `UNIQUE(storage_key)`, `CHECK`s on the type, the size (up to 5 MB), the dimensions and sha256.<br>**`ux_vendor_media_cover`**: at most one cover a vendor; the cover is also copied to `vendor_profiles.cover_image_url`.<br>index(vendor_profile_id, created_at DESC). Photos are stored without their EXIF or GPS data | ✅ |
| — | `media_blobs` (V12) | storage_key (PK), content BYTEA, created_at | The bytes of each photo, kept in PostgreSQL so no paid file storage is needed. Only `DatabaseMediaStorage` reads or writes it, behind the `MediaStorage` interface | ✅ |
| — | `favourites` (Favourite, V5) | user_id, vendor_profile_id, created_at | `UNIQUE(user_id, vendor_profile_id)`, index(vendor_profile_id); rows are deleted with the user or the vendor profile | ✅ |
| 10 | `vendor_availability` (VendorAvailability, V6) | vendor_profile_id, day, status (BLOCKED), note | `UNIQUE(vendor_profile_id, day)`. A blocked day refuses requests and confirmations. Read by the public busy-days endpoint; vendors edit it in the studio calendar (since B2) | ✅ |

### Events & collaboration

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 6 | `events` (Event, V6) | owner_id → users, event_category_id, custom_category_name, title, description, event_date, start_time, end_time, city, venue_address, latitude, longitude, guest_count, total_budget, status (PLANNING/CONFIRMED/COMPLETED/CANCELLED), is_demo | `CHECK guest_count >= 0`, `CHECK total_budget >= 0`, times both null or end after start, index(owner_id, event_date) | ✅ |
| 7 | `event_members` (EventMember, V6; invitations V14) | event_id, user_id (null until an invitation is accepted), invite_email, role (OWNER/EDITOR/VIEWER), status (INVITED/ACCEPTED/DECLINED), invite_token_hash (the SHA-256 of the link code; the code itself is never stored), invited_at, invite_expires_at, responded_at | `UNIQUE(event_id, user_id)`, `UNIQUE(event_id, lower(invite_email))`, `UNIQUE(invite_token_hash)`, one OWNER per event, index(event_id, id).<br>V14 `CHECK`s: the hash is 64 hex characters; an open invitation has an address, a hash and an end date; an accepted member has an account; the owner is never an invitation. The owner row is created with the event | ✅ |
| — | `shortlist_items` (ShortlistItem, V14) | event_id, vendor_profile_id, package_id (null: the vendor in general), note, added_by_member_id, added_by_name | `UNIQUE(event_id, vendor_profile_id, COALESCE(package_id, 0))`, index(event_id, id). The event, vendor and package cascade, so a deleted package takes its option with it. `added_by_member_id` is not a foreign key: the option stays when that member leaves | ✅ |
| — | `shortlist_votes` (ShortlistVote, V14) | shortlist_item_id, member_id, vote (UP/DOWN) | `UNIQUE(shortlist_item_id, member_id)`. Cascades with the option and with the member, so someone who leaves takes their votes | ✅ |

### Booking

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 11 | `bookings` (Booking, V6) | booking_ref, event_id, customer_id, vendor_profile_id, package_id, a copy of the package name, price and unit, start_at, end_at, all_day, guest_count, customer_note, status, payment_status, estimated_amount, agreed_amount, advance_amount, amount_paid and amount_refunded (cached totals), accepted_quotation_id, rejection_reason, cancelled_by, cancel_reason, confirmed_at, completed_at, cancelled_at, version, is_demo | `UNIQUE(booking_ref)`, `CHECK end_at > start_at`.<br>**`EXCLUDE USING gist (vendor_profile_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status = 'CONFIRMED')`**.<br>**`ux_bookings_open_request`**: one open request per (event, vendor, package).<br>Indexes: (customer_id, status), (vendor_profile_id, status, start_at), (event_id) | ✅ |
| — | `booking_status_history` (V6) | booking_id, from_status, to_status, changed_by, note, created_at | index(booking_id, id) | ✅ |
| 12 | `quotations` (Quotation, V6) and `quotation_line_items` | booking_id, version_no, amount, advance_amount, terms, valid_until, status (SENT/ACCEPTED/DECLINED/SUPERSEDED/EXPIRED/WITHDRAWN); line items: quotation_id, position, label, amount | `UNIQUE(booking_id, version_no)`, `CHECK amount >= 0`, `CHECK 0 <= advance_amount <= amount`.<br>**`ux_quotations_one_sent`**: one SENT version per booking | ✅ |
| 13 | `messages` (Message, V6) | booking_id, sender_id, body, read_at | `CHECK` non-blank body, index(booking_id, created_at, id) | ✅ |
| 14 | `payments` (Payment, V6) | booking_id, amount, kind (ADVANCE/INSTALMENT/FINAL/REFUND), method (CASH/UPI/BANK_TRANSFER/CARD/SIMULATED), status (RECORDED/CONFIRMED/FAILED), refund_of_id → payments, reference, note, paid_at, recorded_by, confirmed_at (V12), is_demo | `CHECK amount > 0`, `CHECK (kind = 'REFUND') = (refund_of_id IS NOT NULL)`, `ck_payments_confirmed_at`: a time exactly when CONFIRMED, index(booking_id, id), partial index on confirmed_at. Records only: no money moves through Eventora. The earnings page counts payments by the day they were confirmed | ✅ |

### Planning

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 16 | `budget_categories` (BudgetCategory, V7) | event_id, vendor_category_id (the service type it tracks), name, allocated_amount, sort_order, version | `UNIQUE(event_id, lower(name))`, one category per service type (`UNIQUE(event_id, vendor_category_id)` where set), `CHECK allocated_amount >= 0` | ✅ |
| 17 | `expenses` (Expense, V7) | event_id, budget_category_id, title, amount, paid_amount, due_date, note, created_by_id, version; paid_by_member_id and paid_by_name (V14, who paid) | `CHECK amount > 0`, `CHECK 0 <= paid_amount <= amount`, index(event_id), index(budget_category_id).<br>`ck_expenses_paid_by`: both payer columns or neither. `paid_by_member_id` is not a foreign key, so the record stays when that member leaves | ✅ |
| 18 | `tasks` (Task, V7) | event_id, title, note, due_date, priority (LOW/MEDIUM/HIGH), vendor_category_id, done, done_at, suggested, version | `CHECK` that `done` and `done_at` agree, index(event_id, done, due_date) | ✅ |

The total budget is `events.total_budget`. The first design's `budgets` and `schedule_items` tables weren't needed and aren't built.

### Guests & invitations

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 19 | `guests` (Guest, V7) | event_id, name, phone, email, group_label, party_size, rsvp_token, and the reply: response (PENDING/ATTENDING/DECLINED), attendee_count, dietary (NONE/VEG/NON_VEG/VEGAN/JAIN/OTHER), rsvp_note, responded_at; invited_at, version | `UNIQUE(rsvp_token)`, `CHECK party_size BETWEEN 1 AND 50`, an attendee count from 1 to the party size only when attending, index(event_id, response) | ✅ |
| 21 | `invitations` (Invitation, V7) | event_id, template_code (classic/floral/festive/minimal), title, host_names, message, venue_text, dress_code, rsvp_deadline, collect_dietary, version | `UNIQUE(event_id)`: one invitation an event | ✅ |

Each guest's reply is kept on their own row, through their private RSVP link, so the first design's `rsvps` table isn't built.

### Engagement & platform

| # | Table | Key columns | Constraints / indexes | Phase |
|---|---|---|---|---|
| 22 | `reviews` (Review, V12) | booking_id (NOT NULL), vendor_profile_id, customer_id, rating, title, body, status (PUBLISHED/FLAGGED/HIDDEN), reply_body, reply_created_at, reply_updated_at, is_demo | `UNIQUE(booking_id)`, `CHECK rating BETWEEN 1 AND 5`, `CHECK` a body of 20 to 2000 characters, `CHECK` the status, `CHECK` that a reply has both times; index(vendor_profile_id, created_at DESC, id DESC), index(customer_id).<br>Verified by construction: only the booking's customer can write one, once the booking is COMPLETED. FLAGGED is still shown; HIDDEN is not shown and not counted in `vendor_profiles.rating_avg` and `review_count`, which are worked out in the same transaction as each change | ✅ |
| 23 | `notifications` (Notification, V6) | user_id, type, title, body, link, booking_id, read_at; email_state (PENDING/SENT/SKIPPED/FAILED), email_attempts, email_next_at, emailed_at (V10, the email outbox: [EMAIL.md](EMAIL.md)) | index(user_id, created_at DESC, id DESC), partial index on unread rows, partial index on emails waiting (`email_state = 'PENDING'`); `CHECK` that a waiting email has a time and only a sent one has `emailed_at` | ✅ |
| 24 | `ai_conversations` (AiConversation, V16) | user_id, event_id (null: a general chat, or the event was deleted), title (from the first question, at most 80 characters), message_count, last_message_at | `CHECK` a title that isn't blank, `CHECK message_count BETWEEN 0 AND 100`; index(user_id, last_message_at DESC, id DESC), partial index(event_id). The user cascades; deleting the event keeps the chat without its link | ✅ |
| — | `ai_messages` (AiMessage, V16) | conversation_id, role (USER/ASSISTANT), content, action (the quick tool), result_json (a quick tool's structured answer, as text), source (AI/FALLBACK), applied_at | `CHECK`s: the role and action, content up to 4000 characters, only answers have a source, only quick tool answers have a result, only a checklist answer can be applied; index(conversation_id, id). Cascades with its chat | ✅ |
| — | `ai_usage` (V16) | user_id, day (India time), used | `PRIMARY KEY(user_id, day)`, `CHECK used >= 0`. The model's answers per customer per day: a slot is taken before the model is asked and given back when no answer came | ✅ |
| 25 | `admin_activity_logs` (AdminActivityLog, V13) | admin_id, action, target_type (VENDOR/USER/CATEGORY/REVIEW/COMPLAINT/SETTING), target_id, target_label, details (a flat JSON object, as text), ip_address, created_at | index(created_at DESC, id DESC), index(target_type, target_id, created_at DESC), index(action, created_at DESC); `CHECK` that details is a JSON object. Written in the same transaction as the change | ✅ |
| — | `complaints` (Complaint, V13) | raised_by_id, booking_id (optional, one of the raiser's own), subject, description, status (OPEN/IN_REVIEW/RESOLVED/CLOSED), assigned_admin_id, resolution, version | index(raised_by_id, created_at DESC, id DESC), index(status, created_at DESC, id DESC), partial index(booking_id); `CHECK`s on the lengths, that a RESOLVED one has a resolution, and that an OPEN one has no admin or resolution | ✅ |
| — | `platform_settings` (V13) | setting_key (PK), value, updated_at, updated_by_id, version. Which keys exist, their type and limits are in the code (`PlatformSettingKey`); the descriptions are in `i18n/settings.properties`. Seeded with the four settings | `CHECK` on the key's form | ✅ |
| — | `review_reports` (V13) | review_id, reporter_id, reason, created_at, resolved_at, resolved_by_id. A report is open until an admin publishes or hides the review | `UNIQUE(review_id, reporter_id)`: one report a person; `CHECK` a reason of 3 to 500 characters, `CHECK` that only a resolved report names who resolved it; partial index on open reports (review_id, created_at DESC), index(reporter_id) | ✅ |

## Relationship diagrams

### Identity, catalogue and marketplace (Phase 1–2)

```mermaid
erDiagram
  users ||--o| customer_profiles : "has (customer)"
  users ||--o| vendor_profiles : "has (vendor)"
  vendor_profiles ||--o{ vendor_profile_categories : offers
  vendor_categories ||--o{ vendor_profile_categories : groups
  vendor_profiles ||--o{ vendor_service_areas : serves
  vendor_profiles ||--o{ services : provides
  vendor_categories ||--o{ services : "classifies"
  services ||--o{ service_packages : "priced as"
  vendor_profiles ||--o{ vendor_media : shows
  event_categories ||--o{ event_category_services : suggests
  vendor_categories ||--o{ event_category_services : "is suggested for"
  users ||--o{ favourites : saves
  vendor_profiles ||--o{ favourites : "saved in"
```

### Events and booking (Phase 3)

```mermaid
erDiagram
  users ||--o{ events : owns
  event_categories ||--o{ events : types
  events ||--o{ event_members : "shared with"
  users ||--o{ event_members : "member of"
  events ||--o{ bookings : contains
  users ||--o{ bookings : "requests (customer)"
  vendor_profiles ||--o{ bookings : receives
  service_packages ||--o{ bookings : "booked as"
  bookings ||--o{ quotations : "negotiated by"
  bookings ||--o{ booking_status_history : "audited by"
  bookings ||--o{ messages : "discussed in"
  bookings ||--o{ payments : "paid through"
  vendor_profiles ||--o{ vendor_availability : blocks
  users ||--o{ notifications : receives
```

### Planning, guests and engagement (Phase 4–8)

```mermaid
erDiagram
  events ||--o{ budget_categories : "split into"
  events ||--o{ expenses : records
  budget_categories |o--o{ expenses : groups
  event_members |o..o{ expenses : "paid by (no FK)"
  events ||--o{ tasks : "checklist"
  events ||--o{ guests : invites
  events ||--o| invitations : publishes
  bookings ||--o| reviews : "reviewed by"
  vendor_profiles ||--o{ reviews : receives
  reviews ||--o{ review_reports : "reported in"
  users ||--o{ review_reports : reports
  users ||--o{ ai_conversations : chats
  events |o..o{ ai_conversations : "about (set null)"
  ai_conversations ||--o{ ai_messages : contains
  users ||--o{ ai_usage : "answers per day"
  users ||--o{ admin_activity_logs : "performs (admin)"
  events ||--o{ shortlist_items : shortlists
  vendor_profiles ||--o{ shortlist_items : "put forward"
  service_packages |o--o{ shortlist_items : "package chosen"
  shortlist_items ||--o{ shortlist_votes : "voted by"
  event_members ||--o{ shortlist_votes : casts
```

## Many-to-many relationships

| Relationship | Join table |
|---|---|
| Vendor ↔ VendorCategory | `vendor_profile_categories` |
| EventCategory ↔ VendorCategory (suggested services and default budget split) | `event_category_services` |
| User ↔ VendorProfile (favourites) | `favourites` |
| User ↔ Event (collaboration, with a role) | `event_members` |
