package com.eventora.geocoding;

import java.math.BigDecimal;
import java.util.Optional;

/** Turns an address into coordinates. */
public interface Geocoder {

    /** A point on the map, in degrees with at most six decimal places. */
    record Coordinates(BigDecimal latitude, BigDecimal longitude) {}

    /**
     * The best match for this address, or empty when there is none.
     *
     * @throws GeocodingException when the service could not answer (network, refusal, bad reply)
     */
    Optional<Coordinates> find(String address);

    /** The service did not answer. {@code status} is the HTTP status, or 0 when there was none. */
    class GeocodingException extends RuntimeException {

        private final int status;

        public GeocodingException(String message, int status, Throwable cause) {
            super(message, cause);
            this.status = status;
        }

        public int status() {
            return status;
        }
    }
}
