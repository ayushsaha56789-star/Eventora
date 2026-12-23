package com.eventora.booking;

/**
 * A note the server writes on a booking's history itself, as a code the app shows in the reader's
 * language. Each comes with the quotation's version.
 */
public enum HistoryNote {
    /** The vendor sent a quotation. */
    QUOTATION_SENT,
    /** The customer accepted a quotation. */
    QUOTATION_ACCEPTED,
    /** The customer declined a quotation; the history note holds their reason. */
    QUOTATION_DECLINED
}
