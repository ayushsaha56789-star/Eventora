package com.eventora.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.rsvp.*}: limits for the public RSVP links, per client address, to slow down
 * anyone guessing links. {@code maxViews} counts page and calendar downloads; {@code maxReplies}
 * counts replies.
 */
@ConfigurationProperties("eventora.rsvp")
public record RsvpProperties(int maxViews, int maxReplies, Duration window) {

    public RsvpProperties {
        maxViews = maxViews <= 0 ? 120 : maxViews;
        maxReplies = maxReplies <= 0 ? 30 : maxReplies;
        window = window == null || window.isNegative() || window.isZero() ? Duration.ofMinutes(10) : window;
    }
}
