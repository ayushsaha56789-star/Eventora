package com.eventora.booking;

import java.util.EnumSet;
import java.util.Set;

/** Where a booking is in its life. Moves are checked by {@link BookingStateMachine}. */
public enum BookingStatus {
    REQUESTED,
    QUOTATION_SENT,
    ACCEPTED,
    CONFIRMED,
    CANCELLED,
    COMPLETED,
    REJECTED;

    /** Statuses in which the request is still live (it blocks a duplicate request). */
    public static final Set<BookingStatus> OPEN = EnumSet.of(REQUESTED, QUOTATION_SENT, ACCEPTED, CONFIRMED);

    /** Statuses in which money can change hands. */
    public static final Set<BookingStatus> PAYABLE = EnumSet.of(ACCEPTED, CONFIRMED, COMPLETED);

    public boolean isOpen() {
        return OPEN.contains(this);
    }

    public boolean isTerminal() {
        return !isOpen();
    }
}
