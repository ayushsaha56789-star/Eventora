-- Text the server writes, in the reader's language.
--
-- Notifications and booking history notes used to be stored as finished English sentences, so a
-- Hindi page showed them in English. Now they keep a message code and its values as well; the
-- sentence is put together when someone reads it, in their language.
-- (V7 is kept free for the planning tools, which are not part of this change.)

-- Notifications: the code of the message (see i18n/notifications.properties) and its values, each
-- written as "type:name=value", for example "money:amount=12500.00" or "text:ref=EV-2027-0001".
-- title and body still hold the English text: notifications from before this change have no code
-- and are shown as stored.
ALTER TABLE notifications
    ADD COLUMN message_key  VARCHAR(80),
    ADD COLUMN message_args TEXT[] NOT NULL DEFAULT '{}';

-- Booking history: a code for the notes the server writes itself, with the quotation's version.
-- note is now only what a person wrote (the customer's reason when they decline a quotation).
ALTER TABLE booking_status_history
    ADD COLUMN note_code         VARCHAR(40),
    ADD COLUMN quotation_version INT,
    ADD CONSTRAINT ck_booking_history_note_code
        CHECK (note_code IN ('QUOTATION_SENT', 'QUOTATION_ACCEPTED', 'QUOTATION_DECLINED')),
    ADD CONSTRAINT ck_booking_history_quotation_version
        CHECK ((note_code IS NULL AND quotation_version IS NULL)
            OR (note_code IS NOT NULL AND quotation_version IS NOT NULL AND quotation_version >= 1));

-- Existing notes in the old English form get their code. Only on the status change each belongs to,
-- as the server wrote them; a note someone typed is left alone.
UPDATE booking_status_history
SET note_code         = 'QUOTATION_SENT',
    quotation_version = substring(note FROM '^Quotation v([0-9]{1,6}) sent$')::INT,
    note              = NULL
WHERE to_status = 'QUOTATION_SENT'
  AND note_code IS NULL
  AND note ~ '^Quotation v[0-9]{1,6} sent$';

UPDATE booking_status_history
SET note_code         = 'QUOTATION_ACCEPTED',
    quotation_version = substring(note FROM '^Quotation v([0-9]{1,6}) accepted$')::INT,
    note              = NULL
WHERE to_status = 'ACCEPTED'
  AND note_code IS NULL
  AND note ~ '^Quotation v[0-9]{1,6} accepted$';

-- "Quotation v2 declined: <reason>" keeps the reason (which can run over several lines) as the note.
UPDATE booking_status_history
SET note_code         = 'QUOTATION_DECLINED',
    quotation_version = substring(note FROM '^Quotation v([0-9]{1,6}) declined: ')::INT,
    note              = regexp_replace(note, '^Quotation v[0-9]{1,6} declined: ', '')
WHERE to_status = 'REJECTED'
  AND note_code IS NULL
  AND note ~ '^Quotation v[0-9]{1,6} declined: .';
