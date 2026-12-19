package com.eventora.payment;

/** How the money was said to move. Eventora does not process payments; these are records only. */
public enum PaymentMethod {
    CASH,
    UPI,
    BANK_TRANSFER,
    CARD,
    SIMULATED
}
