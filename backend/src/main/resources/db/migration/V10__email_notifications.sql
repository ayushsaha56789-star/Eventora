-- Notifications by email. Optional: nothing is emailed unless the server is set up to send mail
-- (eventora.mail.mode, see docs/EMAIL.md). The in-app notifications work as before either way.
-- (V7 is kept free for the planning tools, which are not part of this change.)

-- Each user can turn the emails off on their account page. On unless they do.
ALTER TABLE users
    ADD COLUMN email_notifications BOOLEAN NOT NULL DEFAULT TRUE;

-- The notifications table is also the email queue (an "outbox"): a notification is marked
-- PENDING in the same transaction as the change it describes, and a background job sends it
-- afterwards. So a booking change is never lost because the mail server was slow or down, and an
-- email is never sent for a change that was rolled back.
--   email_state    NULL: not to be emailed (written while emails were off, or before this change)
--                  PENDING: waiting to be sent; SENT; SKIPPED (opted out, demo account, already
--                  read in the app, or too old); FAILED (gave up after a few tries)
--   email_attempts how many times sending was tried
--   email_next_at  when to try (next); only while PENDING
--   emailed_at     when it was sent
ALTER TABLE notifications
    ADD COLUMN email_state    VARCHAR(10),
    ADD COLUMN email_attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN email_next_at  TIMESTAMPTZ,
    ADD COLUMN emailed_at     TIMESTAMPTZ,
    ADD CONSTRAINT ck_notifications_email_state
        CHECK (email_state IN ('PENDING', 'SENT', 'SKIPPED', 'FAILED')),
    ADD CONSTRAINT ck_notifications_email_attempts CHECK (email_attempts >= 0),
    ADD CONSTRAINT ck_notifications_email_pending
        CHECK ((email_state = 'PENDING') = (email_next_at IS NOT NULL)),
    ADD CONSTRAINT ck_notifications_emailed_at
        CHECK ((email_state = 'SENT') = (emailed_at IS NOT NULL));

-- The job looks only at the waiting ones, so the index holds only those.
CREATE INDEX ix_notifications_email_due ON notifications (email_next_at) WHERE email_state = 'PENDING';
