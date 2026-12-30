package com.eventora.geocoding;

import com.eventora.config.GeocodingProperties;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import tools.jackson.databind.json.JsonMapper;

/**
 * Looks an address up with OpenStreetMap Nominatim's search ({@code format=jsonv2}, best match only).
 * The request carries the address text and nothing else about the vendor: no name, no account, no
 * contact details. Pacing (one request a second) is the caller's job: see {@link GeocodingQueue}.
 *
 * <p>Redirects aren't followed, so the request only ever goes to the configured address, and a
 * reply is read up to {@value #MAX_REPLY_BYTES} bytes (one place in jsonv2 is about 1 KB).
 */
public class NominatimGeocoder implements Geocoder {

    /** Coordinates are stored with six decimal places (NUMERIC(9, 6), about 10 cm). */
    private static final int SCALE = 6;
    private static final BigDecimal LAT_LIMIT = BigDecimal.valueOf(90);
    private static final BigDecimal LNG_LIMIT = BigDecimal.valueOf(180);
    static final int MAX_REPLY_BYTES = 64 * 1024;
    private static final Pattern DECIMAL = Pattern.compile("-?\\d{1,3}(\\.\\d{1,15})?");

    private final GeocodingProperties properties;
    private final JsonMapper json;
    private final HttpClient http;

    public NominatimGeocoder(GeocodingProperties properties, JsonMapper json) {
        this.properties = properties;
        this.json = json;
        this.http = HttpClient.newBuilder()
                .connectTimeout(properties.timeout())
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    /** One search result; Nominatim sends the coordinates as strings. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record Place(String lat, String lon) {}

    @Override
    public Optional<Coordinates> find(String address) {
        HttpRequest request = HttpRequest.newBuilder(searchUri(address))
                .timeout(properties.timeout())
                .header("User-Agent", properties.userAgent())
                .header("Accept", "application/json")
                .header("Accept-Language", "en")
                .GET()
                .build();
        int status;
        byte[] body;
        try {
            HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            status = response.statusCode();
            try (InputStream in = response.body()) {
                body = status == 200 ? in.readNBytes(MAX_REPLY_BYTES + 1) : new byte[0];
            }
        } catch (IOException e) {
            throw new GeocodingException("The geocoding service could not be reached (" + e.getClass().getSimpleName() + ")", 0, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GeocodingException("Geocoding was interrupted", 0, e);
        }
        if (status != 200) {
            throw new GeocodingException("The geocoding service answered HTTP " + status, status, null);
        }
        if (body.length > MAX_REPLY_BYTES) {
            throw new GeocodingException("The geocoding service sent a reply over " + MAX_REPLY_BYTES + " bytes", 200, null);
        }
        return parse(new String(body, StandardCharsets.UTF_8));
    }

    /** The search address: {@code q}, the format, one result, and the countries to search. */
    URI searchUri(String address) {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("q", address);
        params.put("format", "jsonv2");
        params.put("limit", "1");
        if (!properties.countryCodes().isEmpty()) {
            params.put("countrycodes", properties.countryCodes());
        }
        String query = params.entrySet().stream()
                .map(e -> e.getKey() + "=" + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
        String base = properties.url().toString();
        return URI.create(base + (properties.url().getRawQuery() == null ? "?" : "&") + query);
    }

    Optional<Coordinates> parse(String body) {
        Place[] places;
        try {
            places = json.readValue(body, Place[].class);
        } catch (RuntimeException e) {
            throw new GeocodingException("The geocoding service sent a reply that is not a list of places", 200, e);
        }
        if (places == null || places.length == 0 || places[0] == null) {
            return Optional.empty();
        }
        BigDecimal latitude = degrees(places[0].lat(), LAT_LIMIT);
        BigDecimal longitude = degrees(places[0].lon(), LNG_LIMIT);
        return Optional.of(new Coordinates(latitude, longitude));
    }

    private static BigDecimal degrees(String text, BigDecimal limit) {
        String plain = text == null ? "" : text.strip();
        // Plain decimals only, as Nominatim sends them: no exponent, so no huge number can be built.
        if (!DECIMAL.matcher(plain).matches()) {
            throw new GeocodingException("The geocoding service sent coordinates that are not numbers", 200, null);
        }
        BigDecimal value = new BigDecimal(plain).setScale(SCALE, RoundingMode.HALF_UP);
        if (value.abs().compareTo(limit) > 0) {
            throw new GeocodingException("The geocoding service sent coordinates out of range", 200, null);
        }
        return value;
    }
}
