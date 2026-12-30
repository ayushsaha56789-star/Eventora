package com.eventora.admin;

/** What an admin did, as written to the activity log. The list is in docs/API.md. */
public enum ActivityAction {
    VENDOR_APPROVED,
    VENDOR_REJECTED,
    VENDOR_SUSPENDED,
    VENDOR_REINSTATED,
    USER_SUSPENDED,
    USER_REACTIVATED,
    CATEGORY_CREATED,
    CATEGORY_UPDATED,
    CATEGORY_DELETED,
    REVIEW_HIDDEN,
    REVIEW_PUBLISHED,
    COMPLAINT_TAKEN,
    COMPLAINT_RESOLVED,
    COMPLAINT_CLOSED,
    COMPLAINT_REOPENED,
    SETTINGS_UPDATED
}
