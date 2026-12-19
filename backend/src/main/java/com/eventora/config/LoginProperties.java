package com.eventora.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code eventora.security.login.*}: failed-login limit per client address and email. */
@ConfigurationProperties("eventora.security.login")
public record LoginProperties(int maxFailures, Duration window) {

    public LoginProperties {
        maxFailures = maxFailures <= 0 ? 5 : maxFailures;
        window = window == null ? Duration.ofMinutes(15) : window;
    }
}
