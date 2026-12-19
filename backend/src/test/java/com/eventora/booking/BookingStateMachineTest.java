package com.eventora.booking;

import static com.eventora.booking.BookingStatus.ACCEPTED;
import static com.eventora.booking.BookingStatus.CANCELLED;
import static com.eventora.booking.BookingStatus.COMPLETED;
import static com.eventora.booking.BookingStatus.CONFIRMED;
import static com.eventora.booking.BookingStatus.QUOTATION_SENT;
import static com.eventora.booking.BookingStatus.REJECTED;
import static com.eventora.booking.BookingStatus.REQUESTED;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.common.exception.ApiException;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class BookingStateMachineTest {

    /** The full table from docs/BOOKING_WORKFLOW.md. Every pair not listed must be refused. */
    private static final Map<BookingStatus, Set<BookingStatus>> EXPECTED = Map.of(
            REQUESTED, EnumSet.of(QUOTATION_SENT, ACCEPTED, REJECTED, CANCELLED),
            QUOTATION_SENT, EnumSet.of(QUOTATION_SENT, ACCEPTED, REJECTED, CANCELLED),
            ACCEPTED, EnumSet.of(CONFIRMED, CANCELLED),
            CONFIRMED, EnumSet.of(COMPLETED, CANCELLED),
            COMPLETED, EnumSet.noneOf(BookingStatus.class),
            REJECTED, EnumSet.noneOf(BookingStatus.class),
            CANCELLED, EnumSet.noneOf(BookingStatus.class));

    @Test
    void allowsExactlyTheDocumentedMoves() {
        for (BookingStatus from : BookingStatus.values()) {
            for (BookingStatus to : BookingStatus.values()) {
                boolean expected = EXPECTED.get(from).contains(to);
                assertThat(BookingStateMachine.canMove(from, to)).as(from + " -> " + to).isEqualTo(expected);
                if (expected) {
                    BookingStateMachine.check(from, to);
                } else {
                    assertThatThrownBy(() -> BookingStateMachine.check(from, to))
                            .as(from + " -> " + to)
                            .isInstanceOfSatisfying(ApiException.class, e -> {
                                assertThat(e.getStatus().value()).isEqualTo(409);
                                assertThat(e.getCode()).isEqualTo("INVALID_STATUS_TRANSITION");
                            });
                }
            }
            assertThat(BookingStateMachine.next(from)).isEqualTo(EXPECTED.get(from));
        }
    }

    @Test
    void missingStatusesAreNeverAMove() {
        for (BookingStatus status : BookingStatus.values()) {
            assertThat(BookingStateMachine.canMove(null, status)).isFalse();
            assertThat(BookingStateMachine.canMove(status, null)).isFalse();
        }
        assertThatThrownBy(() -> BookingStateMachine.check(REQUESTED, null))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void terminalStatusesAreClosed() {
        assertThat(EnumSet.allOf(BookingStatus.class).stream().filter(BookingStatus::isTerminal))
                .containsExactlyInAnyOrder(COMPLETED, REJECTED, CANCELLED);
        assertThat(BookingStatus.OPEN).containsExactlyInAnyOrder(REQUESTED, QUOTATION_SENT, ACCEPTED, CONFIRMED);
    }
}
