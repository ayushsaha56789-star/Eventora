-- Phase 2: customers can save vendors as favourites.
-- One row per (customer, vendor). Rows go away with the user or the vendor profile.

CREATE TABLE favourites (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id           BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    vendor_profile_id BIGINT      NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ux_favourites_user_vendor UNIQUE (user_id, vendor_profile_id)
);

-- The unique constraint already indexes (user_id, ...); this one serves "who saved this vendor".
CREATE INDEX ix_favourites_vendor_profile ON favourites (vendor_profile_id);

