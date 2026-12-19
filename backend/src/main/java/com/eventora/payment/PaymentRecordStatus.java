package com.eventora.payment;

/**
 * RECORDED: the customer says they paid; the vendor has not confirmed it yet. CONFIRMED: counts
 * towards the booking's payment status. FAILED: the vendor says the money did not arrive.
 */
public enum PaymentRecordStatus {
    RECORDED,
    CONFIRMED,
    FAILED
}
