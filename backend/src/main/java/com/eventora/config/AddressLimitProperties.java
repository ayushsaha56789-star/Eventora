package com.eventora.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.security.address-limits.*}: sign-ups and sign-ins per client address, whatever
 * the email. Each one runs bcrypt, which keeps a server thread busy, and a sign-up also adds rows,
 * so without a limit one client can slow every page down (B7 check: 40 parallel sign-ins took every
 * answer from 0.08 s to about 2 s) or make accounts without end.
 *
 * <p>The defaults leave room for a classroom or office behind one address and for mobile networks
 * that share addresses. Local runs (application-dev.yml) and the tests raise them.
 */
@ConfigurationProperties("eventora.security.address-limits")
public record AddressLimitProperties(int maxSignUps, int maxSignIns, Duration window) {

    public AddressLimitProperties {
        maxSignUps = maxSignUps <= 0 ? 30 : maxSignUps;
        maxSignIns = maxSignIns <= 0 ? 100 : maxSignIns;
        window = window == null || window.isNegative() || window.isZero() ? Duration.ofMinutes(15) : window;
    }
}
