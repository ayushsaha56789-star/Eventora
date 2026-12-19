package com.eventora.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code eventora.cors.allowed-origins}: comma-separated browser origins allowed to call the API. */
@ConfigurationProperties("eventora.cors")
public record CorsProperties(List<String> allowedOrigins) {

    public CorsProperties {
        allowedOrigins = allowedOrigins == null ? List.of() : allowedOrigins.stream()
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }
}
