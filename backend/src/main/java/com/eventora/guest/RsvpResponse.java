package com.eventora.guest;

/** A guest's reply to the invitation. PENDING until they (or the host for them) answer. */
public enum RsvpResponse {
    PENDING,
    ATTENDING,
    DECLINED
}
