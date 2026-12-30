package com.eventora.admin;

/** What kind of record an activity-log row is about. Matches ck_admin_activity_target (V13). */
public enum ActivityTarget {
    VENDOR,
    USER,
    CATEGORY,
    REVIEW,
    COMPLAINT,
    SETTING
}
