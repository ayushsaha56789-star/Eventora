package com.eventora.notification;

public enum NotificationType {
    BOOKING_REQUESTED,
    QUOTATION_SENT,
    QUOTATION_DECLINED,
    BOOKING_ACCEPTED,
    BOOKING_REJECTED,
    BOOKING_CONFIRMED,
    BOOKING_COMPLETED,
    BOOKING_CANCELLED,
    PAYMENT_RECORDED,
    PAYMENT_CONFIRMED,
    PAYMENT_REJECTED,
    PAYMENT_REFUNDED,
    MESSAGE_RECEIVED,
    /** A guest replied through their RSVP link; links to the event's guest list. */
    RSVP_RECEIVED
}
