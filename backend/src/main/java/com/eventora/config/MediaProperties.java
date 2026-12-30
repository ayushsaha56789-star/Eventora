package com.eventora.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.media.*}: vendor photos are kept in the database (no paid file storage), so the
 * total they may take is capped well inside a free database plan. Uploads past the cap are refused
 * with {@code 409 MEDIA_STORAGE_FULL}; nothing else stops working.
 */
@ConfigurationProperties("eventora.media")
public record MediaProperties(int maxTotalMb) {

    public MediaProperties {
        maxTotalMb = maxTotalMb <= 0 ? 300 : maxTotalMb;
    }

    public long maxTotalBytes() {
        return maxTotalMb * 1024L * 1024L;
    }
}
