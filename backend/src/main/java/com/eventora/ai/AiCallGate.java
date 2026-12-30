package com.eventora.ai;

import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Limits how many model calls wait for Google at the same time. A call holds a request thread for
 * as long as Google takes (up to {@code eventora.ai.timeout}), and the server has 20 of them: in the
 * B7 review, one customer sending their daily questions all at once could have made every page wait.
 *
 * <p>At most {@link #MAX_AT_ONCE} calls run at once, and one at a time per customer; the assistant
 * page sends one question at a time anyway. Nothing waits for a place: a chat question is answered
 * at once with {@code 503 AI_BUSY} or {@code 429 AI_IN_PROGRESS}, and a quick tool gives its
 * built-in answer. Per server and in memory.
 */
@Component
class AiCallGate {

    static final int MAX_AT_ONCE = 3;
    static final long BUSY_RETRY_SECONDS = 10;
    static final long IN_PROGRESS_RETRY_SECONDS = 5;

    private final Semaphore places;
    private final Set<Long> asking = ConcurrentHashMap.newKeySet();

    AiCallGate() {
        this(MAX_AT_ONCE);
    }

    AiCallGate(int places) {
        this.places = new Semaphore(places);
    }

    /** A place for one model call; closing it gives the place back (once). */
    final class Pass implements AutoCloseable {

        private final Long userId;
        private final AtomicBoolean open = new AtomicBoolean(true);

        private Pass(Long userId) {
            this.userId = userId;
        }

        @Override
        public void close() {
            if (open.compareAndSet(true, false)) {
                places.release();
                asking.remove(userId);
            }
        }
    }

    /** A place for the customer's call, or a 429 or 503 that says when to try again. */
    Pass enter(Long userId) {
        if (!asking.add(userId)) {
            throw new AiService.RetryLater(HttpStatus.TOO_MANY_REQUESTS, "AI_IN_PROGRESS",
                    "Your last question is still being answered. Send the next one when it has finished.",
                    IN_PROGRESS_RETRY_SECONDS);
        }
        if (!places.tryAcquire()) {
            asking.remove(userId);
            throw new AiService.RetryLater(HttpStatus.SERVICE_UNAVAILABLE, "AI_BUSY",
                    "Many people are asking the AI right now. Please try again in a few seconds.",
                    BUSY_RETRY_SECONDS);
        }
        return new Pass(userId);
    }

    /** A place for the customer's call, or none when {@link #enter} would refuse. */
    Optional<Pass> tryEnter(Long userId) {
        try {
            return Optional.of(enter(userId));
        } catch (AiService.RetryLater busy) {
            return Optional.empty();
        }
    }

    /** Places free now, for tests. */
    int free() {
        return places.availablePermits();
    }
}
