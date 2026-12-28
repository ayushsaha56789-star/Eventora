package com.eventora.common.web;

import com.eventora.common.exception.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/**
 * Allows at most {@code limit} calls per key in each window of {@code window}, counted from the
 * key's first call. In memory: it resets on restart and is per instance, which is enough for one
 * backend instance. Used to slow down guessing on public endpoints such as the RSVP page.
 */
public final class FixedWindowLimiter {

    static final int MAX_TRACKED_KEYS = 10_000;

    private final int limit;
    private final Duration window;
    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    public FixedWindowLimiter(int limit, Duration window, Clock clock) {
        if (limit <= 0 || window.isNegative() || window.isZero()) {
            throw new IllegalArgumentException("The limit and the window must be positive.");
        }
        this.limit = limit;
        this.window = window;
        this.clock = clock;
    }

    /** Counts a call; false when the key has used up its calls for the current window. */
    public boolean tryAcquire(String key) {
        Instant now = clock.instant();
        if (windows.size() > MAX_TRACKED_KEYS) {
            windows.values().removeIf(w -> w.expired(now, window));
        }
        Window w = windows.compute(key, (k, current) -> current == null || current.expired(now, window)
                ? new Window(now, 1)
                : new Window(current.start(), current.calls() + 1));
        return w.calls() <= limit;
    }

    /**
     * Counts a call from the client's address. Over the limit it sets {@code Retry-After} and
     * throws 429 {@code TOO_MANY_REQUESTS}.
     */
    public void acquireOrThrow(HttpServletRequest request, HttpServletResponse response) {
        String key = request.getRemoteAddr();
        if (!tryAcquire(key)) {
            long seconds = retryAfterSeconds(key);
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(seconds));
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS",
                    "Too many requests from your network. Try again in about "
                            + Math.max(1, (seconds + 59) / 60) + " minute(s).");
        }
    }

    /** Whole seconds until the key's window ends (at least 1). */
    public long retryAfterSeconds(String key) {
        Window w = windows.get(key);
        if (w == null) {
            return 1;
        }
        return Math.max(1, Duration.between(clock.instant(), w.start().plus(window)).toSeconds());
    }

    int trackedKeys() {
        return windows.size();
    }

    private record Window(Instant start, int calls) {
        boolean expired(Instant now, Duration window) {
            return !now.isBefore(start.plus(window));
        }
    }
}
