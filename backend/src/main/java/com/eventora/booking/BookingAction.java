package com.eventora.booking;

/**
 * What the signed-in party may do next with a booking. The list in each booking response is worked
 * out by {@link BookingRules}, which the service also uses to check each request.
 */
public enum BookingAction {
    SEND_QUOTATION,
    ACCEPT,
    REJECT,
    CONFIRM,
    COMPLETE,
    CANCEL,
    ACCEPT_QUOTATION,
    DECLINE_QUOTATION,
    RECORD_PAYMENT,
    REFUND,
    MESSAGE,
    /** The customer may review the completed booking (once). */
    REVIEW
}
