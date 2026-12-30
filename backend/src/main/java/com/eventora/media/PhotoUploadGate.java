package com.eventora.media;

import com.eventora.common.exception.ApiException;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Limits how many photo uploads are read and saved at the same time. An upload holds the photo in
 * memory two or three times over (about 15 MB for a 5 MB photo). In the B7 memory check, 20 at once
 * from new vendor accounts slowed the 512 MB server to 46 seconds an upload, and 40 at once used up
 * its memory and stopped it.
 *
 * <p>The gate is taken before the upload's transaction starts, so an upload that waits holds no
 * database connection. A vendor can have one upload running at a time; the studio page sends
 * photos one by one anyway.
 */
@Component
class PhotoUploadGate {

    /** About 45 MB of photos in memory at most, well within the heap. */
    static final int MAX_AT_ONCE = 3;
    /** How long an upload waits for a free place before it gets "busy". */
    static final Duration WAIT = Duration.ofSeconds(1);
    static final String RETRY_AFTER_SECONDS = "5";

    private final Semaphore places;
    private final Duration wait;
    private final Set<Long> uploading = ConcurrentHashMap.newKeySet();

    PhotoUploadGate() {
        this(MAX_AT_ONCE, WAIT);
    }

    PhotoUploadGate(int places, Duration wait) {
        this.places = new Semaphore(places, true);
        this.wait = wait;
    }

    /** Runs {@code upload} once there is room, or answers 429 or 503 with a Retry-After header. */
    <T> T run(Long userId, HttpServletResponse response, Supplier<T> upload) {
        if (!uploading.add(userId)) {
            response.setHeader(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS);
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "UPLOAD_IN_PROGRESS",
                    "Your other photo is still uploading. Send the next one when it has finished.");
        }
        try {
            if (!takePlace()) {
                response.setHeader(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS);
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "UPLOADS_BUSY",
                        "Many photos are being uploaded right now. Try again in a few seconds.");
            }
            try {
                return upload.get();
            } finally {
                places.release();
            }
        } finally {
            uploading.remove(userId);
        }
    }

    private boolean takePlace() {
        try {
            return places.tryAcquire(wait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
