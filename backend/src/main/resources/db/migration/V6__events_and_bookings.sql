-- Phase 3: customer events, the booking workflow (requests, quotations, status history),
-- simulated payments, booking messages, in-app notifications and vendor blocked days.
--
-- The business rules live in Java (booking/BookingStateMachine, booking/BookingService). The
-- constraints below are a second line of defence: they hold even if application code is bypassed.

-- Needed for the exclusion constraint on bookings (equality on a BIGINT inside a GiST index).
-- btree_gist ships with PostgreSQL and is a trusted extension, so the database owner can create it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
CREATE TABLE events (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id             BIGINT         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    event_category_id    BIGINT         NOT NULL REFERENCES event_categories (id) ON DELETE RESTRICT,
    -- Only for the 'custom' event type: the customer's own name for it.
    custom_category_name VARCHAR(80),
    title                VARCHAR(120)   NOT NULL,
    description          TEXT,
    event_date           DATE           NOT NULL,
    -- Local times in India (Asia/Kolkata). No times means an all-day event.
    start_time           TIME,
    end_time             TIME,
    city                 VARCHAR(80)    NOT NULL,
    venue_address        VARCHAR(300),
    latitude             NUMERIC(9, 6),
    longitude            NUMERIC(9, 6),
    guest_count          INT,
    total_budget         NUMERIC(12, 2),
    status               VARCHAR(20)    NOT NULL DEFAULT 'PLANNING',
    is_demo              BOOLEAN        NOT NULL DEFAULT false,
    version              BIGINT         NOT NULL DEFAULT 0,
    created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT ck_events_status CHECK (status IN ('PLANNING', 'CONFIRMED', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT ck_events_guest_count CHECK (guest_count IS NULL OR guest_count >= 0),
    CONSTRAINT ck_events_total_budget CHECK (total_budget IS NULL OR total_budget >= 0),
    CONSTRAINT ck_events_times CHECK (
        (start_time IS NULL AND end_time IS NULL)
        OR (start_time IS NOT NULL AND end_time IS NULL)
        OR (start_time IS NOT NULL AND end_time > start_time)),
    CONSTRAINT ck_events_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_events_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);

CREATE INDEX ix_events_owner_date ON events (owner_id, event_date);
CREATE INDEX ix_events_category ON events (event_category_id);

-- Who can see or change an event. The OWNER row is created with the event; invitations to
-- EDITORs and VIEWERs arrive in Phase 8 (user_id stays NULL until an invitation is accepted).
CREATE TABLE event_members (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id     BIGINT       NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    user_id      BIGINT       REFERENCES users (id) ON DELETE CASCADE,
    invite_email VARCHAR(254),
    role         VARCHAR(20)  NOT NULL,
    status       VARCHAR(20)  NOT NULL DEFAULT 'ACCEPTED',
    invite_token VARCHAR(64),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_event_members_role CHECK (role IN ('OWNER', 'EDITOR', 'VIEWER')),
    CONSTRAINT ck_event_members_status CHECK (status IN ('INVITED', 'ACCEPTED', 'DECLINED')),
    CONSTRAINT ck_event_members_who CHECK (user_id IS NOT NULL OR invite_email IS NOT NULL),
    CONSTRAINT ux_event_members_user UNIQUE (event_id, user_id),
    CONSTRAINT ux_event_members_token UNIQUE (invite_token)
);

CREATE UNIQUE INDEX ux_event_members_email ON event_members (event_id, lower(invite_email));
CREATE INDEX ix_event_members_user ON event_members (user_id);
-- Exactly one owner per event.
CREATE UNIQUE INDEX ux_event_members_owner ON event_members (event_id) WHERE role = 'OWNER';

-- ---------------------------------------------------------------------------
-- Vendor blocked days (editing arrives with the vendor dashboard in Phase 5)
-- ---------------------------------------------------------------------------
CREATE TABLE vendor_availability (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendor_profile_id BIGINT       NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    day               DATE         NOT NULL,
    status            VARCHAR(20)  NOT NULL DEFAULT 'BLOCKED',
    note              VARCHAR(200),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_vendor_availability_status CHECK (status IN ('BLOCKED')),
    CONSTRAINT ux_vendor_availability_day UNIQUE (vendor_profile_id, day)
);

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
CREATE TABLE bookings (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_ref           VARCHAR(20)    NOT NULL,
    event_id              BIGINT         NOT NULL REFERENCES events (id) ON DELETE RESTRICT,
    customer_id           BIGINT         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    vendor_profile_id     BIGINT         NOT NULL REFERENCES vendor_profiles (id) ON DELETE RESTRICT,
    -- NULL for a quotation enquiry that is not tied to a package.
    package_id            BIGINT         REFERENCES service_packages (id) ON DELETE RESTRICT,
    -- A copy of the package as it was when the request was sent, so later edits by the vendor
    -- do not change what the customer asked for.
    package_name          VARCHAR(120),
    package_price         NUMERIC(12, 2),
    package_price_unit    VARCHAR(20),
    start_at              TIMESTAMPTZ    NOT NULL,
    end_at                TIMESTAMPTZ    NOT NULL,
    all_day               BOOLEAN        NOT NULL,
    guest_count           INT,
    customer_note         TEXT,
    status                VARCHAR(20)    NOT NULL DEFAULT 'REQUESTED',
    payment_status        VARCHAR(20)    NOT NULL DEFAULT 'NOT_REQUIRED',
    -- Calculated in Java from the package price; NULL when it cannot be worked out up front.
    estimated_amount      NUMERIC(12, 2),
    agreed_amount         NUMERIC(12, 2),
    advance_amount        NUMERIC(12, 2),
    -- Kept in step with the payments table by the application (sum of confirmed payments).
    amount_paid           NUMERIC(12, 2) NOT NULL DEFAULT 0,
    amount_refunded       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    accepted_quotation_id BIGINT,
    rejection_reason      VARCHAR(500),
    cancelled_by          VARCHAR(20),
    cancel_reason         VARCHAR(500),
    confirmed_at          TIMESTAMPTZ,
    completed_at          TIMESTAMPTZ,
    cancelled_at          TIMESTAMPTZ,
    is_demo               BOOLEAN        NOT NULL DEFAULT false,
    version               BIGINT         NOT NULL DEFAULT 0,
    created_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT ux_bookings_ref UNIQUE (booking_ref),
    CONSTRAINT ck_bookings_period CHECK (end_at > start_at),
    CONSTRAINT ck_bookings_status CHECK (status IN
        ('REQUESTED', 'QUOTATION_SENT', 'ACCEPTED', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'REJECTED')),
    CONSTRAINT ck_bookings_payment_status CHECK (payment_status IN
        ('NOT_REQUIRED', 'PENDING', 'ADVANCE_PAID', 'PARTIALLY_PAID', 'FULLY_PAID', 'REFUNDED')),
    CONSTRAINT ck_bookings_price_unit CHECK (package_price_unit IS NULL
        OR package_price_unit IN ('FIXED', 'PER_GUEST', 'PER_HOUR', 'PER_DAY')),
    CONSTRAINT ck_bookings_guest_count CHECK (guest_count IS NULL OR guest_count > 0),
    CONSTRAINT ck_bookings_amounts CHECK (
        (estimated_amount IS NULL OR estimated_amount >= 0)
        AND (agreed_amount IS NULL OR agreed_amount >= 0)
        AND (advance_amount IS NULL OR (advance_amount >= 0 AND agreed_amount IS NOT NULL
                                        AND advance_amount <= agreed_amount))
        AND amount_paid >= 0 AND amount_refunded >= 0),
    CONSTRAINT ck_bookings_cancelled_by CHECK (cancelled_by IS NULL OR cancelled_by IN ('CUSTOMER', 'VENDOR')),
    -- Two CONFIRMED bookings of one vendor can never overlap in time.
    CONSTRAINT ex_bookings_vendor_slot EXCLUDE USING gist (
        vendor_profile_id WITH =,
        tstzrange(start_at, end_at, '[)') WITH &&
    ) WHERE (status = 'CONFIRMED')
);

CREATE INDEX ix_bookings_customer_status ON bookings (customer_id, status);
CREATE INDEX ix_bookings_vendor_status_start ON bookings (vendor_profile_id, status, start_at);
CREATE INDEX ix_bookings_event ON bookings (event_id);
-- One open request per event, vendor and package (or package-less enquiry).
CREATE UNIQUE INDEX ux_bookings_open_request ON bookings (event_id, vendor_profile_id, COALESCE(package_id, 0))
    WHERE status IN ('REQUESTED', 'QUOTATION_SENT', 'ACCEPTED', 'CONFIRMED');

CREATE TABLE booking_status_history (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id  BIGINT       NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
    from_status VARCHAR(20),
    to_status   VARCHAR(20)  NOT NULL,
    changed_by  BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    note        VARCHAR(500),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_booking_status_history_booking ON booking_status_history (booking_id, id);

-- ---------------------------------------------------------------------------
-- Quotations
-- ---------------------------------------------------------------------------
CREATE TABLE quotations (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id     BIGINT         NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
    version_no     INT            NOT NULL,
    amount         NUMERIC(12, 2) NOT NULL,
    advance_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    terms          TEXT,
    valid_until    DATE           NOT NULL,
    status         VARCHAR(20)    NOT NULL DEFAULT 'SENT',
    created_by     BIGINT         REFERENCES users (id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT ux_quotations_version UNIQUE (booking_id, version_no),
    CONSTRAINT ck_quotations_amount CHECK (amount >= 0),
    CONSTRAINT ck_quotations_advance CHECK (advance_amount >= 0 AND advance_amount <= amount),
    CONSTRAINT ck_quotations_status CHECK (status IN ('SENT', 'ACCEPTED', 'DECLINED', 'SUPERSEDED', 'EXPIRED', 'WITHDRAWN'))
);

-- At most one quotation per booking is waiting for the customer.
CREATE UNIQUE INDEX ux_quotations_one_sent ON quotations (booking_id) WHERE status = 'SENT';

CREATE TABLE quotation_line_items (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    quotation_id BIGINT         NOT NULL REFERENCES quotations (id) ON DELETE CASCADE,
    position     INT            NOT NULL,
    label        VARCHAR(120)   NOT NULL,
    amount       NUMERIC(12, 2) NOT NULL,
    CONSTRAINT ux_quotation_line_items_position UNIQUE (quotation_id, position),
    CONSTRAINT ck_quotation_line_items_amount CHECK (amount >= 0)
);

ALTER TABLE bookings
    ADD CONSTRAINT fk_bookings_accepted_quotation
        FOREIGN KEY (accepted_quotation_id) REFERENCES quotations (id) ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- Messages, payments and notifications
-- ---------------------------------------------------------------------------
CREATE TABLE messages (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id BIGINT        NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
    sender_id  BIGINT        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    body       VARCHAR(2000) NOT NULL,
    read_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_messages_body CHECK (length(btrim(body)) > 0)
);

CREATE INDEX ix_messages_booking_created ON messages (booking_id, created_at, id);

-- Simulated payment records: no money moves through Eventora.
CREATE TABLE payments (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id   BIGINT         NOT NULL REFERENCES bookings (id) ON DELETE RESTRICT,
    amount       NUMERIC(12, 2) NOT NULL,
    kind         VARCHAR(20)    NOT NULL,
    method       VARCHAR(20)    NOT NULL,
    -- RECORDED = noted by the customer, waiting for the vendor; CONFIRMED counts towards the
    -- payment status; FAILED = the vendor says it did not arrive.
    status       VARCHAR(20)    NOT NULL,
    reference    VARCHAR(100),
    note         VARCHAR(300),
    paid_at      TIMESTAMPTZ    NOT NULL,
    refund_of_id BIGINT         REFERENCES payments (id) ON DELETE RESTRICT,
    recorded_by  BIGINT         REFERENCES users (id) ON DELETE SET NULL,
    is_demo      BOOLEAN        NOT NULL DEFAULT false,
    created_at   TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT ck_payments_amount CHECK (amount > 0),
    CONSTRAINT ck_payments_kind CHECK (kind IN ('ADVANCE', 'INSTALMENT', 'FINAL', 'REFUND')),
    CONSTRAINT ck_payments_method CHECK (method IN ('CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'SIMULATED')),
    CONSTRAINT ck_payments_status CHECK (status IN ('RECORDED', 'CONFIRMED', 'FAILED')),
    CONSTRAINT ck_payments_refund CHECK ((kind = 'REFUND') = (refund_of_id IS NOT NULL))
);

CREATE INDEX ix_payments_booking ON payments (booking_id, id);

CREATE TABLE notifications (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type       VARCHAR(40)  NOT NULL,
    title      VARCHAR(160) NOT NULL,
    body       VARCHAR(500),
    link       VARCHAR(300),
    booking_id BIGINT       REFERENCES bookings (id) ON DELETE CASCADE,
    read_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_notifications_user_created ON notifications (user_id, created_at DESC, id DESC);
CREATE INDEX ix_notifications_user_unread ON notifications (user_id) WHERE read_at IS NULL;
