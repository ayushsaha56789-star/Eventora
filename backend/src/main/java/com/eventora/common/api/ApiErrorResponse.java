package com.eventora.common.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.Map;

/**
 * Body of every error response:
 * {@code { "success": false, "error": { "code", "message", "fields" }, "path", "timestamp" }}.
 * {@code code} is a stable, machine-readable value (for example {@code EMAIL_TAKEN}) that the
 * frontend uses to choose a translated message.
 */
public record ApiErrorResponse(boolean success, ErrorBody error, String path, Instant timestamp) {

    public static ApiErrorResponse of(String code, String message, Map<String, String> fields, String path) {
        return new ApiErrorResponse(false, new ErrorBody(code, message, fields), path, Instant.now());
    }

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record ErrorBody(String code, String message, Map<String, String> fields) {}
}
