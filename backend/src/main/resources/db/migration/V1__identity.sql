-- Identity: user accounts and customer profiles.
-- Vendor profiles are created in V3, after the catalogue they reference.

CREATE TABLE users (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email              VARCHAR(254) NOT NULL,
    password_hash      VARCHAR(100) NOT NULL,
    full_name          VARCHAR(120) NOT NULL,
    phone              VARCHAR(20),
    role               VARCHAR(20)  NOT NULL,
    status             VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
    preferred_language VARCHAR(5)   NOT NULL DEFAULT 'en',
    last_login_at      TIMESTAMPTZ,
    is_demo            BOOLEAN      NOT NULL DEFAULT false,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_users_role     CHECK (role IN ('CUSTOMER', 'VENDOR', 'ADMIN')),
    CONSTRAINT ck_users_status   CHECK (status IN ('ACTIVE', 'SUSPENDED')),
    CONSTRAINT ck_users_language CHECK (preferred_language IN ('en', 'hi')),
    -- The application stores emails in lower case; this keeps it that way.
    CONSTRAINT ck_users_email_lower CHECK (email = lower(email))
);

CREATE UNIQUE INDEX ux_users_email ON users (lower(email));
CREATE INDEX ix_users_role ON users (role);

CREATE TABLE customer_profiles (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    city       VARCHAR(80),
    avatar_url VARCHAR(500),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ux_customer_profiles_user UNIQUE (user_id)
);
