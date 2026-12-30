package com.eventora.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.media.*}: vendor photos are kept in the database (no paid file storage), so the
 * total they may take is capped well inside a free database plan. Uploads past the cap are refused
 * with {@code 409 MEDIA_STORAGE_FULL}; nothing else stops working.
 *
 * <p>Registering as a vendor is free, so photos from vendors an admin hasn't approved yet share a
 * smaller pool inside that cap ({@code waitingMaxTotalMb}, refused with
 * {@code 409 MEDIA_WAITING_STORAGE_FULL}). However many new accounts upload, approved vendors keep
 * the rest of the space.
 */
@ConfigurationProperties("eventora.media")
public record MediaProperties(int maxTotalMb, int waitingMaxTotalMb) {

    public MediaProperties {
        maxTotalMb = maxTotalMb <= 0 ? 300 : maxTotalMb;
        waitingMaxTotalMb = waitingMaxTotalMb <= 0 ? Math.min(50, maxTotalMb) : Math.min(waitingMaxTotalMb, maxTotalMb);
    }

    public long maxTotalBytes() {
        return maxTotalMb * 1024L * 1024L;
    }

    public long waitingMaxTotalBytes() {
        return waitingMaxTotalMb * 1024L * 1024L;
    }
}
