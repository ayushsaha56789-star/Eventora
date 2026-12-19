package com.eventora.payment;

/** A booking's payment position, worked out by {@link PaymentStatusCalculator}. */
public enum PaymentStatus {
    NOT_REQUIRED,
    PENDING,
    ADVANCE_PAID,
    PARTIALLY_PAID,
    FULLY_PAID,
    REFUNDED
}
