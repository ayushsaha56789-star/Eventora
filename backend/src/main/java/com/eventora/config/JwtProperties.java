package com.eventora.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.jwt.*}. {@code secret} must be at least 32 bytes. When it is blank and
 * {@code allow-generated-secret} is true (dev profile only), a random secret is generated at
 * startup, so tokens stop working after a restart.
 */
@ConfigurationProperties("eventora.jwt")
public record JwtProperties(String secret, Duration expiry, String issuer, boolean allowGeneratedSecret) {

    public JwtProperties {
        expiry = expiry == null ? Duration.ofHours(8) : expiry;
        issuer = issuer == null || issuer.isBlank() ? "eventora" : issuer;
    }
}
