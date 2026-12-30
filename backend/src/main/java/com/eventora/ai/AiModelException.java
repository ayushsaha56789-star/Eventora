package com.eventora.ai;

import java.time.Duration;

/**
 * The model gave no usable answer. {@code retryAfter} is set for {@link Kind#QUOTA}.
 *
 * <p>{@link #counted()} says whether the call still counts against the customer's daily answers:
 * it does once Google has worked on it (it answered, even with something that can't be used, or
 * it took too long), because Google counts it against the project's free quota too. Only a call
 * Google refused or never received is given back.
 */
public class AiModelException extends Exception {

    public enum Kind {
        /** Google's own rate or daily limit was reached (HTTP 429). */
        QUOTA,
        /** The model could not be reached, or Google refused the request. */
        UNAVAILABLE,
        /** No answer within {@code eventora.ai.timeout}. */
        TIMEOUT,
        /** An answer came, but not one that can be used (not JSON, wrong shape, blocked, cut short, too big). */
        BAD_RESPONSE
    }

    private final Kind kind;
    private final Duration retryAfter;
    private final boolean counted;

    public AiModelException(Kind kind, String message) {
        this(kind, message, null, null);
    }

    public AiModelException(Kind kind, String message, Duration retryAfter, Throwable cause) {
        this(kind, message, retryAfter, cause, kind == Kind.TIMEOUT || kind == Kind.BAD_RESPONSE);
    }

    public AiModelException(Kind kind, String message, Duration retryAfter, Throwable cause, boolean counted) {
        super(message, cause);
        this.kind = kind;
        this.retryAfter = retryAfter;
        this.counted = counted;
    }

    public Kind kind() {
        return kind;
    }

    public Duration retryAfter() {
        return retryAfter;
    }

    /** True when the call counts against the customer's daily answers. */
    public boolean counted() {
        return counted;
    }
}
