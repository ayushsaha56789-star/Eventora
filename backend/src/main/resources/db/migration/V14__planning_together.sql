-- Backend phase B4 (product Phase 8): planning an event together. The owner invites people by
-- email with a private link, members share a shortlist of vendors and packages and vote on it,
-- and each expense can record which member paid it.
--
-- The rules live in Java (team/TeamService, team/InviteService, shortlist/ShortlistService); the
-- constraints below hold even if application code is bypassed.

-- ---------------------------------------------------------------------------
-- Invitations on event_members (the table exists since V6)
-- ---------------------------------------------------------------------------
-- The link code itself is never stored: only its SHA-256, as 64 hex characters. The code is shown
-- once, to the owner, when the invitation or a new link is made. The hash stays after the
-- invitation is answered, so the link can still say "already accepted" or "declined"; a new link
-- replaces it, and the old one then finds nothing.
ALTER TABLE event_members RENAME COLUMN invite_token TO invite_token_hash;
ALTER TABLE event_members RENAME CONSTRAINT ux_event_members_token TO ux_event_members_token_hash;

ALTER TABLE event_members
    ADD COLUMN invited_at        TIMESTAMPTZ,
    ADD COLUMN invite_expires_at TIMESTAMPTZ,
    ADD COLUMN responded_at      TIMESTAMPTZ,
    ADD CONSTRAINT ck_event_members_token_hash
        CHECK (invite_token_hash IS NULL OR invite_token_hash ~ '^[0-9a-f]{64}$'),
    -- An open invitation has an address, a link and an end date.
    ADD CONSTRAINT ck_event_members_invited
        CHECK (status <> 'INVITED' OR (invite_email IS NOT NULL AND invite_token_hash IS NOT NULL
                                       AND invite_expires_at IS NOT NULL AND invited_at IS NOT NULL)),
    -- Someone who joined has an account. (A declined invitation needs none.)
    ADD CONSTRAINT ck_event_members_accepted CHECK (status <> 'ACCEPTED' OR user_id IS NOT NULL),
    -- The owner is the event's creator, never an invitation.
    ADD CONSTRAINT ck_event_members_owner
        CHECK (role <> 'OWNER' OR (status = 'ACCEPTED' AND invite_token_hash IS NULL));

-- The team list and the member limit read all rows of one event.
CREATE INDEX ix_event_members_event ON event_members (event_id, id);

-- ---------------------------------------------------------------------------
-- Shared shortlist
-- ---------------------------------------------------------------------------
-- A vendor, or one of its packages, that a member put forward. A paused package or a vendor that
-- is no longer approved stays on the list, shown as no longer offered; a deleted package takes its
-- option (and the votes on it) with it.
--
-- added_by_member_id is deliberately not a foreign key: the option stays when the person who added
-- it leaves the event, and added_by_name keeps the name it was added under. Member ids are never
-- reused, so the old id can't match anyone who joins later.
CREATE TABLE shortlist_items (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id           BIGINT        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    vendor_profile_id  BIGINT        NOT NULL REFERENCES vendor_profiles (id) ON DELETE CASCADE,
    -- NULL: the vendor in general, no package chosen.
    package_id         BIGINT        REFERENCES service_packages (id) ON DELETE CASCADE,
    note               VARCHAR(300),
    added_by_member_id BIGINT        NOT NULL,
    added_by_name      VARCHAR(120)  NOT NULL,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_shortlist_items_note CHECK (note IS NULL OR length(btrim(note)) > 0)
);

CREATE INDEX ix_shortlist_items_event ON shortlist_items (event_id, id);
CREATE INDEX ix_shortlist_items_vendor ON shortlist_items (vendor_profile_id);
CREATE INDEX ix_shortlist_items_package ON shortlist_items (package_id);
-- The same vendor and package (or the vendor in general) is on an event's list once.
CREATE UNIQUE INDEX ux_shortlist_items_option ON shortlist_items (event_id, vendor_profile_id, COALESCE(package_id, 0));

-- One vote per member and option. A member who leaves the event takes their votes with them.
CREATE TABLE shortlist_votes (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shortlist_item_id BIGINT       NOT NULL REFERENCES shortlist_items (id) ON DELETE CASCADE,
    member_id         BIGINT       NOT NULL REFERENCES event_members (id) ON DELETE CASCADE,
    vote              VARCHAR(4)   NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_shortlist_votes_vote CHECK (vote IN ('UP', 'DOWN')),
    CONSTRAINT ux_shortlist_votes_member UNIQUE (shortlist_item_id, member_id)
);

CREATE INDEX ix_shortlist_votes_member ON shortlist_votes (member_id);

-- ---------------------------------------------------------------------------
-- Who paid an expense
-- ---------------------------------------------------------------------------
-- An accepted member of the event when it is recorded. Not a foreign key, for the same reason as
-- added_by_member_id: the record of who paid stays true after that person leaves the event.
ALTER TABLE expenses
    ADD COLUMN paid_by_member_id BIGINT,
    ADD COLUMN paid_by_name      VARCHAR(120),
    ADD CONSTRAINT ck_expenses_paid_by CHECK ((paid_by_member_id IS NULL) = (paid_by_name IS NULL));
