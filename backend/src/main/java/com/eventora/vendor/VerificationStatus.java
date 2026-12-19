package com.eventora.vendor;

/** Only APPROVED vendors are visible in public search. New vendors start as PENDING. */
public enum VerificationStatus {
    PENDING,
    APPROVED,
    REJECTED,
    SUSPENDED
}
