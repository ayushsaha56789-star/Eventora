package com.eventora.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class FixedWindowLimiterTest {

    /** A clock the test moves by hand. */
    private static final class MovableClock extends Clock {
        private Instant now = Instant.parse("2027-01-10T06:00:00Z");

        void advance(Duration d) {
            now = now.plus(d);
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    @Test
    void allowsTheLimitThenRefusesUntilTheWindowEnds() {
        MovableClock clock = new MovableClock();
        FixedWindowLimiter limiter = new FixedWindowLimiter(3, Duration.ofMinutes(10), clock);

        assertThat(limiter.tryAcquire("a")).isTrue();
        clock.advance(Duration.ofMinutes(1));
        assertThat(limiter.tryAcquire("a")).isTrue();
        assertThat(limiter.tryAcquire("a")).isTrue();
        assertThat(limiter.tryAcquire("a")).isFalse();
        assertThat(limiter.retryAfterSeconds("a")).isEqualTo(9 * 60);
        assertThat(limiter.tryAcquire("b")).as("other keys are counted apart").isTrue();

        clock.advance(Duration.ofMinutes(9));
        assertThat(limiter.tryAcquire("a")).as("a new window").isTrue();
        assertThat(limiter.retryAfterSeconds("unknown")).isEqualTo(1);
    }

    @Test
    void oldKeysAreDroppedWhenThereAreTooMany() {
        MovableClock clock = new MovableClock();
        FixedWindowLimiter limiter = new FixedWindowLimiter(1, Duration.ofMinutes(1), clock);
        for (int i = 0; i <= FixedWindowLimiter.MAX_TRACKED_KEYS; i++) {
            limiter.tryAcquire("k" + i);
        }
        clock.advance(Duration.ofMinutes(2));
        limiter.tryAcquire("fresh");

        assertThat(limiter.trackedKeys()).isEqualTo(1);
    }

    @Test
    void theLimitMustBePositive() {
        assertThatThrownBy(() -> new FixedWindowLimiter(0, Duration.ofMinutes(1), Clock.systemUTC()))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new FixedWindowLimiter(1, Duration.ZERO, Clock.systemUTC()))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
