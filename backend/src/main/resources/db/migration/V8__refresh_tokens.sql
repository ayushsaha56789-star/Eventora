-- "Keep me signed in": refresh tokens.
--
-- A sign-in gives the browser a short access token (15 minutes) and a refresh token in an HttpOnly
-- cookie. The app trades the refresh token for a new pair before the access token runs out. Each
-- refresh token works once: using it replaces it with a new one in the same family (one family per
-- sign-in). A replaced token that comes back later means someone else has a copy, so the whole
-- family is revoked and that sign-in ends on every device.
--
-- Only a SHA-256 hash of each token is stored, never the token itself.
-- (V7 is kept free for the planning tools, which are not part of this change.)

CREATE TABLE refresh_tokens (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Hex SHA-256 of the token; the token itself is 32 random bytes and lives only in the cookie.
    token_hash  VARCHAR(64) NOT NULL,
    -- Every token from one sign-in shares the family, so the sign-in can be ended as a whole.
    family_id   UUID        NOT NULL,
    -- True when the user ticked "Keep me signed in": the cookie then outlives the browser session.
    remember    BOOLEAN     NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    -- Set when the token is traded for a new one.
    replaced_at TIMESTAMPTZ,
    -- Set on sign-out, or when the family is ended.
    revoked_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_refresh_tokens_hash UNIQUE (token_hash),
    CONSTRAINT ck_refresh_tokens_hash CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_refresh_tokens_expiry CHECK (expires_at > created_at)
);

CREATE INDEX ix_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX ix_refresh_tokens_user ON refresh_tokens (user_id);
-- For the hourly clean-up of expired tokens.
CREATE INDEX ix_refresh_tokens_expires ON refresh_tokens (expires_at);
