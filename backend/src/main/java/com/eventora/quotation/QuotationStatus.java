package com.eventora.quotation;

/**
 * SENT: waiting for the customer. EXPIRED is not stored: a SENT quotation past its valid-until date
 * is shown as EXPIRED and can no longer be accepted. WITHDRAWN: the booking was rejected or
 * cancelled while the quotation was open.
 */
public enum QuotationStatus {
    SENT,
    ACCEPTED,
    DECLINED,
    SUPERSEDED,
    EXPIRED,
    WITHDRAWN
}
