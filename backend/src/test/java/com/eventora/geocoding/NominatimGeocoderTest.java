package com.eventora.geocoding;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.config.GeocodingProperties;
import com.eventora.geocoding.Geocoder.Coordinates;
import com.eventora.geocoding.Geocoder.GeocodingException;
import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class NominatimGeocoderTest {

    private static NominatimGeocoder geocoder(String url, String countries) {
        GeocodingProperties properties = new GeocodingProperties(true, URI.create(url), null, countries,
                Duration.ofSeconds(1), Duration.ofSeconds(30), Duration.ofSeconds(5));
        return new NominatimGeocoder(properties, JsonMapper.builder().build());
    }

    /** A local server that answers every request the given way, for the life of the test. */
    private static HttpServer server(int status, String location, byte[] body) throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            if (location != null) {
                exchange.getResponseHeaders().add("Location", location);
            }
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            if (body.length > 0) {
                exchange.getResponseBody().write(body);
            }
            exchange.close();
        });
        server.start();
        return server;
    }

    private static String base(HttpServer server) {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/search";
    }

    @Test
    void neverFollowsARedirect() throws Exception {
        HttpServer target = server(200, null, "[{\"lat\":\"1\",\"lon\":\"2\"}]".getBytes(StandardCharsets.UTF_8));
        HttpServer redirecting = server(302, base(target), new byte[0]);
        try {
            assertThatThrownBy(() -> geocoder(base(redirecting), null).find("MG Road, Pune"))
                    .isInstanceOfSatisfying(GeocodingException.class, e -> assertThat(e.status()).isEqualTo(302));
        } finally {
            redirecting.stop(0);
            target.stop(0);
        }
    }

    @Test
    void refusesAReplyBiggerThanAnyRealOne() throws Exception {
        byte[] huge = ("[" + "{\"lat\":\"1\",\"lon\":\"2\"},".repeat(5000) + "{}]").getBytes(StandardCharsets.UTF_8);
        HttpServer big = server(200, null, huge);
        try {
            assertThatThrownBy(() -> geocoder(base(big), null).find("MG Road, Pune"))
                    .isInstanceOf(GeocodingException.class)
                    .hasMessageContaining("over " + NominatimGeocoder.MAX_REPLY_BYTES);
        } finally {
            big.stop(0);
        }
    }

    @Test
    void asksForTheBestMatchOnlyWithTheAddressText() {
        assertThat(geocoder("https://example.test/search", "in").searchUri("12 MG Road, Pune"))
                .hasToString("https://example.test/search?q=12+MG+Road%2C+Pune&format=jsonv2&limit=1&countrycodes=in");
        assertThat(geocoder("https://example.test/search?key=1", "").searchUri("Pune"))
                .hasToString("https://example.test/search?key=1&q=Pune&format=jsonv2&limit=1");
    }

    @Test
    void readsTheFirstPlaceWithSixDecimalPlaces() {
        Coordinates found = geocoder("https://example.test/search", "in").parse("""
                [{"place_id":1,"lat":"18.5246123","lon":"73.8567","display_name":"Pune","importance":0.6},
                 {"lat":"1","lon":"2"}]""").orElseThrow();
        assertThat(found.latitude()).isEqualTo("18.524612");
        assertThat(found.longitude()).isEqualTo("73.856700");
    }

    @Test
    void anEmptyListIsNothingFound() {
        assertThat(geocoder("https://example.test/search", "in").parse("[]")).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"error\":\"Unable to geocode\"}", "not json", "[{\"lat\":\"1e5\",\"lon\":\"2\"}]",
            "[{\"lat\":\"91\",\"lon\":\"2\"}]", "[{\"lat\":\"10\",\"lon\":\"-180.5\"}]", "[{\"lat\":\"10\"}]",
            "[{\"lat\":\"NaN\",\"lon\":\"2\"}]"})
    void anythingElseIsAFailedAnswer(String body) {
        assertThatThrownBy(() -> geocoder("https://example.test/search", "in").parse(body))
                .isInstanceOf(GeocodingException.class);
    }

    @Test
    void settingsAreCheckedAndDefaulted() {
        GeocodingProperties defaults = new GeocodingProperties(false, null, " ", null, Duration.ofMillis(200), null, null);
        assertThat(defaults.url()).isEqualTo(GeocodingProperties.NOMINATIM);
        assertThat(defaults.userAgent()).isEqualTo(GeocodingProperties.DEFAULT_USER_AGENT);
        assertThat(defaults.countryCodes()).isEmpty();
        assertThat(defaults.interval()).as("never under a second").isEqualTo(Duration.ofSeconds(1));
        assertThat(new GeocodingProperties(false, null, null, " IN,np ", null, null, null).countryCodes())
                .isEqualTo("in,np");
        assertThatThrownBy(() -> new GeocodingProperties(false, URI.create("ftp://example.test"), null, null,
                null, null, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GeocodingProperties(false, null, null, "india", null, null, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void retriesWaitLongerEachTimeUpToADay() {
        assertThat(GeocodingQueue.retryAfter(1)).isEqualTo(Duration.ofMinutes(10));
        assertThat(GeocodingQueue.retryAfter(2)).isEqualTo(Duration.ofMinutes(20));
        assertThat(GeocodingQueue.retryAfter(4)).isEqualTo(Duration.ofMinutes(80));
        assertThat(GeocodingQueue.retryAfter(9)).isEqualTo(Duration.ofDays(1));
        assertThat(GeocodingQueue.retryAfter(500)).isEqualTo(Duration.ofDays(1));
    }
}
