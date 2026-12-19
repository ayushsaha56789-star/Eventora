package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.common.exception.ApiException;
import com.eventora.config.LoginProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class LoginAttemptLimiterTest {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-01-01T10:00:00Z"));
    private final LoginAttemptLimiter limiter = new LoginAttemptLimiter(new LoginProperties(3, Duration.ofMinutes(15)), clock);

    @Test
    void blocksAfterMaxFailuresUntilWindowEnds() {
        for (int i = 0; i < 3; i++) {
            assertThatCode(() -> limiter.checkAllowed("ip|a")).doesNotThrowAnyException();
            limiter.recordFailure("ip|a");
        }
        assertThatThrownBy(() -> limiter.checkAllowed("ip|a"))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("15 minute");
        assertThatCode(() -> limiter.checkAllowed("ip|b")).doesNotThrowAnyException();

        clock.advance(Duration.ofMinutes(15));
        assertThatCode(() -> limiter.checkAllowed("ip|a")).doesNotThrowAnyException();
    }

    @Test
    void successResetsTheCount() {
        limiter.recordFailure("k");
        limiter.recordFailure("k");
        limiter.reset("k");
        limiter.recordFailure("k");
        limiter.recordFailure("k");
        assertThatCode(() -> limiter.checkAllowed("k")).doesNotThrowAnyException();
    }

    @Test
    void failuresOutsideTheWindowStartANewCount() {
        limiter.recordFailure("k");
        limiter.recordFailure("k");
        clock.advance(Duration.ofMinutes(16));
        limiter.recordFailure("k");
        limiter.recordFailure("k");
        assertThatCode(() -> limiter.checkAllowed("k")).doesNotThrowAnyException();
    }

    private static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant start) {
            this.now = start;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
