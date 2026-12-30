package com.eventora.review;

/**
 * Where a review stands. PUBLISHED and FLAGGED (reported to admins, still shown) count towards the
 * vendor's rating; HIDDEN (by an admin) does not and is not shown. Reporting and hiding belong to
 * the Phase 7 moderation work.
 */
public enum ReviewStatus {
    PUBLISHED,
    FLAGGED,
    HIDDEN
}
