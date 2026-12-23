package com.eventora.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.security.refresh.*}: how long a sign-in lasts (see auth/RefreshTokenService).
 *
 * @param rememberFor  "Keep me signed in" ticked: the sign-in ends after this long without using the app
 * @param sessionFor   not ticked: the cookie ends with the browser session, and the server forgets the
 *                     sign-in after this long without using the app
 * @param reuseGrace   a replaced token used again within this time is two tabs refreshing at once,
 *                     not a stolen copy
 * @param cookieSecure send the cookie over HTTPS only; turn off only for plain-http local runs
 */
@ConfigurationProperties("eventora.security.refresh")
public record RefreshProperties(Duration rememberFor, Duration sessionFor, Duration reuseGrace, Boolean cookieSecure) {

    public RefreshProperties {
        rememberFor = rememberFor == null ? Duration.ofDays(30) : rememberFor;
        sessionFor = sessionFor == null ? Duration.ofHours(12) : sessionFor;
        reuseGrace = reuseGrace == null ? Duration.ofSeconds(30) : reuseGrace;
        cookieSecure = cookieSecure == null || cookieSecure;
    }
}
