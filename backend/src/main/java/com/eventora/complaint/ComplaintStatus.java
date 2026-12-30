package com.eventora.complaint;

/** OPEN (nobody has it) → IN_REVIEW (an admin took it) → RESOLVED or CLOSED; REOPEN goes back to OPEN. */
public enum ComplaintStatus {
    OPEN,
    IN_REVIEW,
    RESOLVED,
    CLOSED;

    /** Still waiting for an answer; these count towards the open-complaint limit. */
    public boolean isOpen() {
        return this == OPEN || this == IN_REVIEW;
    }
}
