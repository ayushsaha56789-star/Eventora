package com.eventora.review;

/**
 * Where a review stands. PUBLISHED and FLAGGED (reported to admins, still shown) count towards the
 * vendor's rating; HIDDEN (by an admin) does not and is not shown. Reporting and hiding are in
 * {@link com.eventora.admin.ReviewModerationService}.
 */
public enum ReviewStatus {
    PUBLISHED,
    FLAGGED,
    HIDDEN
}
