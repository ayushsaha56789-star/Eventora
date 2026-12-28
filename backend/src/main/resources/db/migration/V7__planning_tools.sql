-- Phase 4: planning tools for an event: the budget split, expenses outside the platform, the
-- checklist, the guest list with personal RSVP links, and the event's invitation.
--
-- Every table hangs off events with ON DELETE CASCADE, so deleting an event (allowed only when it
-- has no bookings) removes its planning data too. Amounts are worked out in Java
-- (budget/BudgetCalculator); the checks below hold even if application code is bypassed.

-- ---------------------------------------------------------------------------
-- Budget
-- ---------------------------------------------------------------------------
-- The event's total budget stays on events.total_budget. These rows split it into categories.
-- A category may be tied to a vendor service type, so bookings for that service count against it.
CREATE TABLE budget_categories (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id           BIGINT        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    vendor_category_id BIGINT        REFERENCES vendor_categories (id) ON DELETE SET NULL,
    name               VARCHAR(80)   NOT NULL,
    allocated_amount   NUMERIC(12, 2) NOT NULL DEFAULT 0,
    sort_order         INT           NOT NULL DEFAULT 0,
    version            BIGINT        NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_categories_allocated CHECK (allocated_amount >= 0),
    CONSTRAINT ck_budget_categories_name CHECK (length(btrim(name)) > 0)
);

CREATE UNIQUE INDEX ux_budget_categories_name ON budget_categories (event_id, lower(name));
-- One category per service type, so each booking counts against exactly one category.
CREATE UNIQUE INDEX ux_budget_categories_service ON budget_categories (event_id, vendor_category_id)
    WHERE vendor_category_id IS NOT NULL;

-- Costs that are not bookings on Eventora (for example return gifts, or a vendor booked elsewhere).
CREATE TABLE expenses (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id           BIGINT        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    budget_category_id BIGINT        REFERENCES budget_categories (id) ON DELETE SET NULL,
    title              VARCHAR(120)  NOT NULL,
    amount             NUMERIC(12, 2) NOT NULL,
    paid_amount        NUMERIC(12, 2) NOT NULL DEFAULT 0,
    due_date           DATE,
    note               VARCHAR(500),
    created_by_id      BIGINT        REFERENCES users (id) ON DELETE SET NULL,
    version            BIGINT        NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_expenses_amount CHECK (amount > 0),
    CONSTRAINT ck_expenses_paid CHECK (paid_amount >= 0 AND paid_amount <= amount),
    CONSTRAINT ck_expenses_title CHECK (length(btrim(title)) > 0)
);

CREATE INDEX ix_expenses_event ON expenses (event_id);
CREATE INDEX ix_expenses_category ON expenses (budget_category_id);

-- ---------------------------------------------------------------------------
-- Checklist
-- ---------------------------------------------------------------------------
CREATE TABLE tasks (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id           BIGINT        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    title              VARCHAR(160)  NOT NULL,
    note               VARCHAR(500),
    due_date           DATE,
    priority           VARCHAR(10)   NOT NULL DEFAULT 'MEDIUM',
    -- The service the task is about (for example "Book a photographer"), for a link to vendors.
    vendor_category_id BIGINT        REFERENCES vendor_categories (id) ON DELETE SET NULL,
    done               BOOLEAN       NOT NULL DEFAULT false,
    done_at            TIMESTAMPTZ,
    -- True for tasks added from the suggested checklist, so it is not added twice.
    suggested          BOOLEAN       NOT NULL DEFAULT false,
    version            BIGINT        NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_tasks_priority CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
    CONSTRAINT ck_tasks_done CHECK ((done AND done_at IS NOT NULL) OR (NOT done AND done_at IS NULL)),
    CONSTRAINT ck_tasks_title CHECK (length(btrim(title)) > 0)
);

CREATE INDEX ix_tasks_event ON tasks (event_id, done, due_date);

-- ---------------------------------------------------------------------------
-- Guests, RSVPs and the invitation
-- ---------------------------------------------------------------------------
-- Each guest (a person or a family) has a personal RSVP link with a random token. The host
-- shares it themselves, for example with a free wa.me link; Eventora sends nothing.
CREATE TABLE guests (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id       BIGINT        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    name           VARCHAR(120)  NOT NULL,
    -- Digits only, with the country code (for example 919876543210), ready for a wa.me link.
    phone          VARCHAR(15),
    email          VARCHAR(254),
    group_label    VARCHAR(60),
    -- How many people the invitation is for.
    party_size     INT           NOT NULL DEFAULT 1,
    rsvp_token     VARCHAR(64)   NOT NULL,
    response       VARCHAR(12)   NOT NULL DEFAULT 'PENDING',
    attendee_count INT,
    dietary        VARCHAR(12),
    rsvp_note      VARCHAR(500),
    responded_at   TIMESTAMPTZ,
    -- Set when the host marks the invitation as sent.
    invited_at     TIMESTAMPTZ,
    version        BIGINT        NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_guests_rsvp_token UNIQUE (rsvp_token),
    CONSTRAINT ck_guests_party_size CHECK (party_size BETWEEN 1 AND 50),
    CONSTRAINT ck_guests_response CHECK (response IN ('PENDING', 'ATTENDING', 'DECLINED')),
    CONSTRAINT ck_guests_attendees CHECK (
        (response = 'ATTENDING' AND attendee_count BETWEEN 1 AND party_size)
        OR (response <> 'ATTENDING' AND attendee_count IS NULL)),
    CONSTRAINT ck_guests_dietary CHECK (dietary IS NULL OR dietary IN ('NONE', 'VEG', 'NON_VEG', 'VEGAN', 'JAIN', 'OTHER')),
    CONSTRAINT ck_guests_phone CHECK (phone IS NULL OR phone ~ '^[0-9]{8,15}$'),
    CONSTRAINT ck_guests_name CHECK (length(btrim(name)) > 0)
);

CREATE INDEX ix_guests_event ON guests (event_id, response);

-- What guests see on their RSVP page. One per event; optional (without it the page shows the
-- event's own title, date and city).
CREATE TABLE invitations (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id        BIGINT        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    template_code   VARCHAR(30)   NOT NULL DEFAULT 'classic',
    title           VARCHAR(120)  NOT NULL,
    host_names      VARCHAR(120),
    message         VARCHAR(1000),
    venue_text      VARCHAR(300),
    dress_code      VARCHAR(120),
    rsvp_deadline   DATE,
    collect_dietary BOOLEAN       NOT NULL DEFAULT true,
    version         BIGINT        NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_invitations_event UNIQUE (event_id),
    CONSTRAINT ck_invitations_template CHECK (template_code IN ('classic', 'floral', 'festive', 'minimal')),
    CONSTRAINT ck_invitations_title CHECK (length(btrim(title)) > 0)
);
