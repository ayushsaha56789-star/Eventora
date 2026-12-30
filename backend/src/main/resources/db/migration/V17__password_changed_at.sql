-- B3 security follow-up (B7 security review): when an account's password last changed.
--
-- An access token issued before this time is refused (auth/AccountCheckFilter), so changing the
-- password ends the other devices' sign-ins at once, not when their access tokens expire (up to
-- 15 minutes later). It is stored to the second, the precision of a token's iat claim, so the
-- token handed out by the change itself is still accepted. NULL: never changed.
ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMPTZ;

ALTER TABLE users ADD CONSTRAINT ck_users_password_changed_at_second
    CHECK (password_changed_at = date_trunc('second', password_changed_at));
