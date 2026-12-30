package com.eventora.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** How many model calls may wait for Google at once: a few in all, one per customer, nobody queues. */
class AiCallGateTest {

    @Test
    void aFullGateTurnsTheNextCallerAwayAtOnce() {
        AiCallGate gate = new AiCallGate(2);
        AiCallGate.Pass first = gate.enter(1L);
        AiCallGate.Pass second = gate.enter(2L);
        assertThat(gate.free()).isZero();

        assertThatThrownBy(() -> gate.enter(3L))
                .isInstanceOfSatisfying(AiService.RetryLater.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getCode()).isEqualTo("AI_BUSY");
                    assertThat(e.seconds()).isEqualTo(AiCallGate.BUSY_RETRY_SECONDS);
                });
        assertThat(gate.tryEnter(3L)).isEmpty();

        // Closing gives the place back once, however often it is closed.
        first.close();
        first.close();
        assertThat(gate.free()).isOne();
        // Turned away while full doesn't count as asking: the customer gets the free place.
        try (AiCallGate.Pass third = gate.enter(3L)) {
            assertThat(gate.free()).isZero();
        }
        second.close();
        assertThat(gate.free()).isEqualTo(2);
    }

    @Test
    void aCustomerAsksOneQuestionAtATime() {
        AiCallGate gate = new AiCallGate(3);
        try (AiCallGate.Pass asking = gate.enter(7L)) {
            assertThatThrownBy(() -> gate.enter(7L))
                    .isInstanceOfSatisfying(AiService.RetryLater.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                        assertThat(e.getCode()).isEqualTo("AI_IN_PROGRESS");
                        assertThat(e.seconds()).isEqualTo(AiCallGate.IN_PROGRESS_RETRY_SECONDS);
                    });
            assertThat(gate.tryEnter(7L)).isEmpty();
            // The refusal took no place, and other customers still get one.
            assertThat(gate.free()).isEqualTo(2);
            gate.enter(8L).close();
        }
        gate.enter(7L).close();
        assertThat(gate.free()).isEqualTo(3);
    }

    @Test
    void theServerWaitsForAtMostThreeAnswers() {
        assertThat(new AiCallGate().free()).isEqualTo(AiCallGate.MAX_AT_ONCE).isEqualTo(3);
    }
}
