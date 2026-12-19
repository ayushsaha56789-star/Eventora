package com.eventora.booking;

import static com.eventora.booking.BookingStatus.ACCEPTED;
import static com.eventora.booking.BookingStatus.CANCELLED;
import static com.eventora.booking.BookingStatus.COMPLETED;
import static com.eventora.booking.BookingStatus.CONFIRMED;
import static com.eventora.booking.BookingStatus.QUOTATION_SENT;
import static com.eventora.booking.BookingStatus.REJECTED;
import static com.eventora.booking.BookingStatus.REQUESTED;

import com.eventora.common.exception.ApiException;
import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * The only allowed booking status moves. Every status change goes through {@link #check}, so an
 * invalid move (for example COMPLETED to CONFIRMED) is refused with 409 INVALID_STATUS_TRANSITION.
 * Who may make each move is decided separately by {@link BookingRules}.
 *
 * <pre>
 * REQUESTED      -> QUOTATION_SENT, ACCEPTED, REJECTED, CANCELLED
 * QUOTATION_SENT -> QUOTATION_SENT (a revised quotation), ACCEPTED, REJECTED, CANCELLED
 * ACCEPTED       -> CONFIRMED, CANCELLED
 * CONFIRMED      -> COMPLETED, CANCELLED
 * COMPLETED, REJECTED, CANCELLED: final
 * </pre>
 */
public final class BookingStateMachine {

    private static final Map<BookingStatus, Set<BookingStatus>> ALLOWED = new EnumMap<>(BookingStatus.class);

    static {
        ALLOWED.put(REQUESTED, EnumSet.of(QUOTATION_SENT, ACCEPTED, REJECTED, CANCELLED));
        ALLOWED.put(QUOTATION_SENT, EnumSet.of(QUOTATION_SENT, ACCEPTED, REJECTED, CANCELLED));
        ALLOWED.put(ACCEPTED, EnumSet.of(CONFIRMED, CANCELLED));
        ALLOWED.put(CONFIRMED, EnumSet.of(COMPLETED, CANCELLED));
        ALLOWED.put(COMPLETED, EnumSet.noneOf(BookingStatus.class));
        ALLOWED.put(REJECTED, EnumSet.noneOf(BookingStatus.class));
        ALLOWED.put(CANCELLED, EnumSet.noneOf(BookingStatus.class));
    }

    private BookingStateMachine() {
    }

    public static boolean canMove(BookingStatus from, BookingStatus to) {
        return from != null && to != null && ALLOWED.get(from).contains(to);
    }

    public static Set<BookingStatus> next(BookingStatus from) {
        return Collections.unmodifiableSet(ALLOWED.get(from));
    }

    public static void check(BookingStatus from, BookingStatus to) {
        if (!canMove(from, to)) {
            throw ApiException.conflict("INVALID_STATUS_TRANSITION",
                    "A booking that is " + label(from) + " cannot be moved to " + label(to) + ".");
        }
    }

    private static String label(BookingStatus status) {
        return status == null ? "new" : status.name().toLowerCase(java.util.Locale.ROOT).replace('_', ' ');
    }
}
