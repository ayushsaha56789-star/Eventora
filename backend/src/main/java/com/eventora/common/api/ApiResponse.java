package com.eventora.common.api;

import java.time.Instant;

/**
 * Envelope for every successful API response:
 * {@code { "success": true, "data": ..., "message": null, "timestamp": ... }}.
 */
public record ApiResponse<T>(boolean success, T data, String message, Instant timestamp) {

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(true, data, null, Instant.now());
    }

    public static <T> ApiResponse<T> ok(T data, String message) {
        return new ApiResponse<>(true, data, message, Instant.now());
    }
}
