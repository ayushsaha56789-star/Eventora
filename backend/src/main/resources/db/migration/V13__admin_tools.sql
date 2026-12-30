-- Phase 7 admin tools (B3): complaints from customers and vendors, platform settings, the admin
-- activity log and reports of reviews. Only new tables; nothing else in the schema changes.
-- review_reports refers to V12's reviews, so V12 runs first.

-- A problem raised by a customer or a vendor, optionally about one of their own bookings.
-- OPEN (nobody has it) -> IN_REVIEW (an admin took it) -> RESOLVED or CLOSED; REOPEN goes back to OPEN.
CREATE TABLE complaints (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    raised_by_id      BIGINT        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    booking_id        BIGINT        REFERENCES bookings (id) ON DELETE SET NULL,
    subject           VARCHAR(120)  NOT NULL,
    description       VARCHAR(2000) NOT NULL,
    status            VARCHAR(20)   NOT NULL DEFAULT 'OPEN',
    assigned_admin_id BIGINT        REFERENCES users (id) ON DELETE SET NULL,
    -- What the admin wrote when resolving or closing it.
    resolution        VARCHAR(500),
    version           BIGINT        NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_complaints_status CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED')),
    CONSTRAINT ck_complaints_subject CHECK (length(btrim(subject)) BETWEEN 1 AND 120),
    CONSTRAINT ck_complaints_description CHECK (length(btrim(description)) BETWEEN 10 AND 2000),
    CONSTRAINT ck_complaints_resolution CHECK (resolution IS NULL OR length(btrim(resolution)) BETWEEN 3 AND 500),
    CONSTRAINT ck_complaints_resolved_has_resolution CHECK (status <> 'RESOLVED' OR resolution IS NOT NULL),
    CONSTRAINT ck_complaints_open_unassigned CHECK (status <> 'OPEN' OR (assigned_admin_id IS NULL AND resolution IS NULL))
);

CREATE INDEX ix_complaints_raised_by ON complaints (raised_by_id, created_at DESC, id DESC);
CREATE INDEX ix_complaints_status ON complaints (status, created_at DESC, id DESC);
CREATE INDEX ix_complaints_booking ON complaints (booking_id) WHERE booking_id IS NOT NULL;

-- Values of the platform settings. Which keys exist, their type and limits are defined in the code
-- (setting/PlatformSettingKey); a key with no row here has its default value.
CREATE TABLE platform_settings (
    setting_key   VARCHAR(60)  PRIMARY KEY,
    value         VARCHAR(500) NOT NULL,
    updated_at    TIMESTAMPTZ,
    updated_by_id BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    version       BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_platform_settings_key CHECK (setting_key ~ '^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$')
);

INSERT INTO platform_settings (setting_key, value) VALUES
    ('registration.customersOpen', 'true'),
    ('registration.vendorsOpen',   'true'),
    ('complaints.maxOpen',         '5'),
    ('ai.dailyLimit',              '20');

-- Every change an admin makes, written in the same transaction as the change itself.
-- details is a flat JSON object, such as {"reason": "...", "from": "PENDING", "to": "APPROVED"}.
-- target_label is the target's readable name when the change was made (business name, email…).
CREATE TABLE admin_activity_logs (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id     BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    action       VARCHAR(40)  NOT NULL,
    target_type  VARCHAR(20)  NOT NULL,
    target_id    BIGINT,
    target_label VARCHAR(254),
    details      TEXT,
    ip_address   VARCHAR(45),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_admin_activity_action CHECK (action ~ '^[A-Z]+(_[A-Z]+)*$'),
    CONSTRAINT ck_admin_activity_target CHECK (target_type IN ('VENDOR', 'USER', 'CATEGORY', 'REVIEW', 'COMPLAINT', 'SETTING')),
    CONSTRAINT ck_admin_activity_details CHECK (details IS NULL OR jsonb_typeof(details::jsonb) = 'object')
);

CREATE INDEX ix_admin_activity_created ON admin_activity_logs (created_at DESC, id DESC);
CREATE INDEX ix_admin_activity_target ON admin_activity_logs (target_type, target_id, created_at DESC);
CREATE INDEX ix_admin_activity_action ON admin_activity_logs (action, created_at DESC);

-- A customer's or vendor's report of a review (POST /api/reviews/{id}/flag), one a person and a
-- review. The review turns FLAGGED and stays shown. An admin keeps it (PUBLISHED) or hides it, and
-- either answer resolves its open reports; resolved reports stay as the record.
CREATE TABLE review_reports (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    review_id      BIGINT       NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
    reporter_id    BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    reason         VARCHAR(500) NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    resolved_at    TIMESTAMPTZ,
    resolved_by_id BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT ux_review_reports_reporter UNIQUE (review_id, reporter_id),
    CONSTRAINT ck_review_reports_reason CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
    CONSTRAINT ck_review_reports_resolved_by CHECK (resolved_at IS NOT NULL OR resolved_by_id IS NULL)
);

CREATE INDEX ix_review_reports_open ON review_reports (review_id, created_at DESC) WHERE resolved_at IS NULL;
CREATE INDEX ix_review_reports_reporter ON review_reports (reporter_id);
