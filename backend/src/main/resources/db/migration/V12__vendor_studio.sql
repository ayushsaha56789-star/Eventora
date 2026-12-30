-- Phase 5: the vendor studio (docs/PHASE5_API.md). A vendor's photos and the verified reviews of
-- completed bookings, and the time each payment was confirmed for the earnings page.
-- (V7 is the planning tools; Flyway runs out of order, so either can arrive first.)

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------

-- The bytes of each photo, kept in PostgreSQL so no paid file storage is needed. Only
-- DatabaseMediaStorage reads or writes this table (behind the MediaStorage interface).
CREATE TABLE media_blobs (
    storage_key VARCHAR(64) PRIMARY KEY,
    content     BYTEA       NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A vendor's gallery. The file type is read from the file's first bytes, not its name, and the
-- photo is stored without its EXIF, GPS and other metadata. The cover is also copied to
-- vendor_profiles.cover_image_url for vendor cards.
CREATE TABLE vendor_media (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendor_profile_id BIGINT       NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    storage_key       VARCHAR(64)  NOT NULL,
    content_type      VARCHAR(20)  NOT NULL,
    size_bytes        INT          NOT NULL,
    width             INT,
    height            INT,
    -- Of the stored bytes; the ETag of GET /api/media/{id}.
    sha256            VARCHAR(64)  NOT NULL,
    caption           VARCHAR(140),
    is_cover          BOOLEAN      NOT NULL DEFAULT false,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ux_vendor_media_storage_key UNIQUE (storage_key),
    CONSTRAINT ck_vendor_media_type CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT ck_vendor_media_size CHECK (size_bytes > 0 AND size_bytes <= 5242880),
    CONSTRAINT ck_vendor_media_dimensions CHECK ((width IS NULL OR width > 0) AND (height IS NULL OR height > 0)),
    CONSTRAINT ck_vendor_media_sha256 CHECK (sha256 ~ '^[0-9a-f]{64}$')
);

-- At most one cover a vendor.
CREATE UNIQUE INDEX ux_vendor_media_cover ON vendor_media (vendor_profile_id) WHERE is_cover;
CREATE INDEX ix_vendor_media_vendor ON vendor_media (vendor_profile_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Verified reviews
-- ---------------------------------------------------------------------------

-- One review a booking, written by the booking's customer once it is COMPLETED, so every review
-- is verified. FLAGGED (reported, still shown) and HIDDEN (by an admin) belong to the moderation
-- work in Phase 7. vendor_profiles.rating_avg and review_count are worked out from the reviews
-- that are not HIDDEN, in the same transaction as each change.
CREATE TABLE reviews (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendor_profile_id BIGINT        NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    booking_id        BIGINT        NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
    customer_id       BIGINT        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    rating            INT           NOT NULL,
    title             VARCHAR(80),
    body              VARCHAR(2000) NOT NULL,
    status            VARCHAR(20)   NOT NULL DEFAULT 'PUBLISHED',
    -- The vendor's public reply; sending it again replaces it.
    reply_body        VARCHAR(1000),
    reply_created_at  TIMESTAMPTZ,
    reply_updated_at  TIMESTAMPTZ,
    is_demo           BOOLEAN       NOT NULL DEFAULT false,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_reviews_booking UNIQUE (booking_id),
    CONSTRAINT ck_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT ck_reviews_body CHECK (char_length(body) BETWEEN 20 AND 2000),
    CONSTRAINT ck_reviews_status CHECK (status IN ('PUBLISHED', 'FLAGGED', 'HIDDEN')),
    CONSTRAINT ck_reviews_reply CHECK ((reply_body IS NULL) = (reply_created_at IS NULL)
        AND (reply_body IS NULL) = (reply_updated_at IS NULL))
);

CREATE INDEX ix_reviews_vendor ON reviews (vendor_profile_id, created_at DESC, id DESC);
CREATE INDEX ix_reviews_customer ON reviews (customer_id);

-- ---------------------------------------------------------------------------
-- When a payment was confirmed
-- ---------------------------------------------------------------------------

-- "Received" on the earnings page counts payments by the day they were confirmed. A payment the
-- vendor records is confirmed at once; one the customer records is confirmed later. Payments
-- confirmed before this column existed take their last change, which was the confirmation.
ALTER TABLE payments ADD COLUMN confirmed_at TIMESTAMPTZ;

UPDATE payments SET confirmed_at = updated_at WHERE status = 'CONFIRMED';

ALTER TABLE payments
    ADD CONSTRAINT ck_payments_confirmed_at CHECK ((status = 'CONFIRMED') = (confirmed_at IS NOT NULL));

CREATE INDEX ix_payments_confirmed_at ON payments (confirmed_at) WHERE confirmed_at IS NOT NULL;
