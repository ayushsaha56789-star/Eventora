package com.eventora.event;

/** OWNER and EDITOR can change an event and book vendors for it; VIEWER can only read. */
public enum MemberRole {
    OWNER,
    EDITOR,
    VIEWER;

    public boolean canEdit() {
        return this != VIEWER;
    }
}
