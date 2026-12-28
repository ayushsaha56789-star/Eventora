package com.eventora.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.rsvp.*}: limits for the private links that work without signing in (RSVP links
 * and invitations to plan an event), per client address, to slow down anyone guessing links.
 * {@code maxViews} counts page and calendar downloads; {@code maxReplies} counts replies (for an
 * invitation: accepting or declining). RSVP links and invitations are counted separately.
 */
@ConfigurationProperties("eventora.rsvp")
public record RsvpProperties(int maxViews, int maxReplies, Duration window) {

    public RsvpProperties {
        maxViews = maxViews <= 0 ? 120 : maxViews;
        maxReplies = maxReplies <= 0 ? 30 : maxReplies;
        window = window == null || window.isNegative() || window.isZero() ? Duration.ofMinutes(10) : window;
    }
}
