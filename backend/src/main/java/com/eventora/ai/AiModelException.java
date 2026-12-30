package com.eventora.ai;

import java.time.Duration;

/** The model gave no usable answer. {@code retryAfter} is set for {@link Kind#QUOTA}. */
public class AiModelException extends Exception {

    public enum Kind {
        /** Google's own rate or daily limit was reached (HTTP 429). */
        QUOTA,
        /** The model could not be reached, timed out, or refused the request. */
        UNAVAILABLE,
        /** An answer came, but not one that can be used (not JSON, wrong shape, blocked). */
        BAD_RESPONSE
    }

    private final Kind kind;
    private final Duration retryAfter;

    public AiModelException(Kind kind, String message) {
        this(kind, message, null, null);
    }

    public AiModelException(Kind kind, String message, Duration retryAfter, Throwable cause) {
        super(message, cause);
        this.kind = kind;
        this.retryAfter = retryAfter;
    }

    public Kind kind() {
        return kind;
    }

    public Duration retryAfter() {
        return retryAfter;
    }
}
