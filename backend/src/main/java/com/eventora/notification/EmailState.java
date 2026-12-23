package com.eventora.notification;

/**
 * Where a notification is on its way to the reader's inbox (see notification/email/EmailOutbox).
 * A notification with no state is not to be emailed: it was written while emails were off.
 */
public enum EmailState {
    /** Waiting to be sent, at {@code emailNextAt}. */
    PENDING,
    SENT,
    /** Not sent, on purpose: emails turned off, a demo account, already read in the app, or too old. */
    SKIPPED,
    /** Not sent: the mail server refused it a few times, or could not be reached. */
    FAILED
}
