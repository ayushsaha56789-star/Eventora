package com.eventora.config;

import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.geocoding.*}: looking up vendor addresses with OpenStreetMap Nominatim, for the
 * maps (see geocoding/GeocodingQueue). Optional and off by default: with it off, vendors have no
 * location and the maps show approximate city areas, as they always could.
 *
 * <p>Nominatim's usage policy (operations.osmfoundation.org/policies/nominatim) asks for at most one
 * request a second, an identifying User-Agent, and results that are cached; this server keeps to it.
 *
 * @param enabled      look addresses up at all ({@code EVENTORA_GEOCODING_ENABLED}, false by default)
 * @param url          the search endpoint; Nominatim's own by default, or a self-hosted copy
 * @param userAgent    sent with every request; it should name this installation and say how to
 *                     reach whoever runs it, such as a web address
 * @param countryCodes the countries to search, as ISO 3166-1 codes separated by commas ("in"); blank for any
 * @param interval     the least time between two requests; never under one second
 * @param scan         how often the database is checked for addresses to look up
 * @param timeout      how long one request may take
 */
@ConfigurationProperties("eventora.geocoding")
public record GeocodingProperties(boolean enabled, URI url, String userAgent, String countryCodes,
                                  Duration interval, Duration scan, Duration timeout) {

    public static final URI NOMINATIM = URI.create("https://nominatim.openstreetmap.org/search");
    public static final String DEFAULT_USER_AGENT = "Eventora/1.0 (self-hosted event planning app)";
    private static final Duration ONE_SECOND = Duration.ofSeconds(1);

    public GeocodingProperties {
        url = url == null ? NOMINATIM : url;
        if (!"https".equals(url.getScheme()) && !"http".equals(url.getScheme())) {
            throw new IllegalArgumentException("eventora.geocoding.url must be an http or https address.");
        }
        userAgent = userAgent == null || userAgent.isBlank() ? DEFAULT_USER_AGENT : userAgent.strip();
        countryCodes = countryCodes == null ? "" : countryCodes.strip().toLowerCase(Locale.ROOT);
        if (!countryCodes.matches("([a-z]{2}(,[a-z]{2})*)?")) {
            throw new IllegalArgumentException(
                    "eventora.geocoding.country-codes must be two-letter codes separated by commas, such as in.");
        }
        interval = interval == null || interval.compareTo(ONE_SECOND) < 0 ? ONE_SECOND : interval;
        scan = scan == null || scan.isNegative() || scan.isZero() ? Duration.ofSeconds(30) : scan;
        timeout = timeout == null || timeout.isNegative() || timeout.isZero() ? Duration.ofSeconds(10) : timeout;
    }
}
