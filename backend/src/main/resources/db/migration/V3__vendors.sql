-- Marketplace: vendor profiles, the categories they offer, the cities they serve,
-- their services and the priced packages for each service.

CREATE TABLE vendor_profiles (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id             BIGINT         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    primary_category_id BIGINT         NOT NULL REFERENCES vendor_categories (id) ON DELETE RESTRICT,
    business_name       VARCHAR(120)   NOT NULL,
    slug                VARCHAR(140)   NOT NULL,
    tagline             VARCHAR(160),
    description         TEXT,
    city                VARCHAR(80)    NOT NULL,
    address             VARCHAR(300),
    latitude            NUMERIC(9, 6),
    longitude           NUMERIC(9, 6),
    phone               VARCHAR(20),
    email               VARCHAR(254),
    website             VARCHAR(300),
    instagram           VARCHAR(100),
    years_in_business   INT,
    -- Lowest active package price and its unit, kept up to date by the application.
    starting_price      NUMERIC(12, 2),
    starting_price_unit VARCHAR(20),
    verification_status VARCHAR(20)    NOT NULL DEFAULT 'PENDING',
    verified_at         TIMESTAMPTZ,
    featured            BOOLEAN        NOT NULL DEFAULT false,
    -- NULL until the vendor has published reviews (Phase 5).
    rating_avg          NUMERIC(3, 2),
    review_count        INT            NOT NULL DEFAULT 0,
    cover_image_url     VARCHAR(300),
    logo_url            VARCHAR(300),
    cancellation_policy TEXT,
    is_demo             BOOLEAN        NOT NULL DEFAULT false,
    version             BIGINT         NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT ux_vendor_profiles_user UNIQUE (user_id),
    CONSTRAINT ux_vendor_profiles_slug UNIQUE (slug),
    CONSTRAINT ck_vendor_profiles_status
        CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
    CONSTRAINT ck_vendor_profiles_price_unit
        CHECK (starting_price_unit IS NULL OR starting_price_unit IN ('FIXED', 'PER_GUEST', 'PER_HOUR', 'PER_DAY')),
    CONSTRAINT ck_vendor_profiles_starting_price CHECK (starting_price IS NULL OR starting_price >= 0),
    CONSTRAINT ck_vendor_profiles_rating CHECK (rating_avg IS NULL OR (rating_avg >= 0 AND rating_avg <= 5)),
    CONSTRAINT ck_vendor_profiles_review_count CHECK (review_count >= 0),
    CONSTRAINT ck_vendor_profiles_years CHECK (years_in_business IS NULL OR years_in_business >= 0),
    CONSTRAINT ck_vendor_profiles_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_vendor_profiles_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);

CREATE INDEX ix_vendor_profiles_status_city ON vendor_profiles (verification_status, lower(city));
CREATE INDEX ix_vendor_profiles_primary_category ON vendor_profiles (primary_category_id);

CREATE TABLE vendor_profile_categories (
    vendor_profile_id  BIGINT NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    vendor_category_id BIGINT NOT NULL REFERENCES vendor_categories (id) ON DELETE RESTRICT,
    PRIMARY KEY (vendor_profile_id, vendor_category_id)
);

CREATE INDEX ix_vendor_profile_categories_category ON vendor_profile_categories (vendor_category_id);

CREATE TABLE vendor_service_areas (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendor_profile_id BIGINT      NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    city              VARCHAR(80) NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ux_vendor_service_areas_city ON vendor_service_areas (vendor_profile_id, lower(city));
CREATE INDEX ix_vendor_service_areas_city ON vendor_service_areas (lower(city));

CREATE TABLE services (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendor_profile_id  BIGINT       NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    vendor_category_id BIGINT       NOT NULL REFERENCES vendor_categories (id) ON DELETE RESTRICT,
    title              VARCHAR(120) NOT NULL,
    description        TEXT,
    active             BOOLEAN      NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_services_vendor_profile ON services (vendor_profile_id);

CREATE TABLE service_packages (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id          BIGINT         NOT NULL REFERENCES services (id) ON DELETE CASCADE,
    name                VARCHAR(120)   NOT NULL,
    description         TEXT,
    price               NUMERIC(12, 2) NOT NULL,
    price_unit          VARCHAR(20)    NOT NULL DEFAULT 'FIXED',
    min_guests          INT,
    max_guests          INT,
    duration_hours      NUMERIC(4, 1),
    inclusions          TEXT[]         NOT NULL DEFAULT '{}',
    extra_charges       TEXT,
    cancellation_policy TEXT,
    active              BOOLEAN        NOT NULL DEFAULT true,
    is_demo             BOOLEAN        NOT NULL DEFAULT false,
    created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT ck_service_packages_price CHECK (price >= 0),
    CONSTRAINT ck_service_packages_unit CHECK (price_unit IN ('FIXED', 'PER_GUEST', 'PER_HOUR', 'PER_DAY')),
    CONSTRAINT ck_service_packages_guests_min CHECK (min_guests IS NULL OR min_guests >= 1),
    CONSTRAINT ck_service_packages_guests CHECK (min_guests IS NULL OR max_guests IS NULL OR min_guests <= max_guests),
    CONSTRAINT ck_service_packages_duration CHECK (duration_hours IS NULL OR duration_hours > 0)
);

CREATE INDEX ix_service_packages_service ON service_packages (service_id);
CREATE INDEX ix_service_packages_price ON service_packages (price);
