package com.eventora.payment;

public enum PaymentKind {
    ADVANCE,
    INSTALMENT,
    FINAL,
    /** Created only by the vendor's refund action, never by "record a payment". */
    REFUND
}
