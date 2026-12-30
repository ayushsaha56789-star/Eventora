package com.eventora.auth;

import com.eventora.common.exception.ApiException;
import com.eventora.config.LoginProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Slows down password guessing: after {@code max-failures} failed logins for the same
 * client address and email within {@code window}, further attempts get 429 until the window
 * ends, with {@code Retry-After}. In-memory, so it resets on restart and is per instance, which is
 * enough for one backend instance.
 */
@Component
public class LoginAttemptLimiter {

    private static final int MAX_TRACKED_KEYS = 10_000;

    private final LoginProperties properties;
    private final Clock clock;
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();

    public LoginAttemptLimiter(LoginProperties properties, Clock clock) {
        this.properties = properties;
        this.clock = clock;
    }

    public void checkAllowed(String key) {
        Attempts current = attempts.get(key);
        Instant now = clock.instant();
        if (current != null && !current.expired(now, properties.window()) && current.failures() >= properties.maxFailures()) {
            Duration left = Duration.between(now, current.windowStart().plus(properties.window()));
            setRetryAfter(Math.max(1, left.toSeconds() + (left.toNanosPart() > 0 ? 1 : 0)));
            long minutes = Math.max(1, left.toMinutes());
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS",
                    "Too many failed login attempts. Try again in about " + minutes + " minute(s).");
        }
    }

    /**
     * The callers (sign-in and the password change in AuthService) don't see the response, so the
     * header goes on the answer of the request being handled, when there is one.
     */
    private static void setRetryAfter(long seconds) {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
                && attributes.getResponse() != null) {
            attributes.getResponse().setHeader(HttpHeaders.RETRY_AFTER, Long.toString(seconds));
        }
    }

    public void recordFailure(String key) {
        Instant now = clock.instant();
        if (attempts.size() >= MAX_TRACKED_KEYS) {
            attempts.values().removeIf(a -> a.expired(now, properties.window()));
            if (attempts.size() >= MAX_TRACKED_KEYS) {
                // Every window still running: forget them rather than let the table grow without bound.
                attempts.clear();
            }
        }
        attempts.compute(key, (k, current) -> current == null || current.expired(now, properties.window())
                ? new Attempts(now, 1)
                : new Attempts(current.windowStart(), current.failures() + 1));
    }

    public void reset(String key) {
        attempts.remove(key);
    }

    private record Attempts(Instant windowStart, int failures) {
        boolean expired(Instant now, Duration window) {
            return !now.isBefore(windowStart.plus(window));
        }
    }
}
