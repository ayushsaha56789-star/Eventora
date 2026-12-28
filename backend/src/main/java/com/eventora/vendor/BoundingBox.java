package com.eventora.vendor;

import com.eventora.common.exception.ApiException;
import java.math.BigDecimal;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * A map area in degrees, from the {@code bbox} parameter {@code west,south,east,north}. At most
 * {@value #MAX_SPAN_DEGREES} degrees across each way; an area across the 180th meridian is not
 * supported (India is nowhere near it).
 */
public record BoundingBox(BigDecimal west, BigDecimal south, BigDecimal east, BigDecimal north) {

    public static final int MAX_SPAN_DEGREES = 5;

    private static final BigDecimal MAX_SPAN = BigDecimal.valueOf(MAX_SPAN_DEGREES);
    private static final BigDecimal LAT_LIMIT = BigDecimal.valueOf(90);
    private static final BigDecimal LNG_LIMIT = BigDecimal.valueOf(180);
    /**
     * Plain decimals only, such as 77.2 or -0.125: no exponent ("1e-999999999" would make the span
     * check build an enormous number), at most 15 decimal places.
     */
    private static final Pattern DECIMAL = Pattern.compile("-?\\d{1,3}(\\.\\d{1,15})?");

    /** @throws ApiException VALIDATION_FAILED on {@code fields.bbox} when the area is not usable */
    public static BoundingBox parse(String bbox) {
        if (bbox == null || bbox.isBlank()) {
            throw invalid("Give the map area as west,south,east,north in degrees.");
        }
        String[] parts = bbox.split(",", -1);
        if (parts.length != 4) {
            throw invalid("Give the map area as four numbers: west,south,east,north.");
        }
        BigDecimal[] values = new BigDecimal[4];
        for (int i = 0; i < 4; i++) {
            values[i] = number(parts[i].strip());
        }
        BigDecimal west = values[0];
        BigDecimal south = values[1];
        BigDecimal east = values[2];
        BigDecimal north = values[3];
        if (outside(south, LAT_LIMIT) || outside(north, LAT_LIMIT) || outside(west, LNG_LIMIT) || outside(east, LNG_LIMIT)) {
            throw invalid("Latitudes must be between -90 and 90 and longitudes between -180 and 180.");
        }
        if (west.compareTo(east) >= 0 || south.compareTo(north) >= 0) {
            throw invalid("West must be less than east, and south less than north.");
        }
        if (east.subtract(west).compareTo(MAX_SPAN) > 0 || north.subtract(south).compareTo(MAX_SPAN) > 0) {
            throw invalid("The map area can be at most " + MAX_SPAN_DEGREES + " degrees across. Zoom in to see vendors.");
        }
        return new BoundingBox(west, south, east, north);
    }

    private static BigDecimal number(String text) {
        if (!DECIMAL.matcher(text).matches()) {
            throw invalid("Each value of the map area must be a number of degrees.");
        }
        return new BigDecimal(text);
    }

    private static boolean outside(BigDecimal value, BigDecimal limit) {
        return value.compareTo(limit.negate()) < 0 || value.compareTo(limit) > 0;
    }

    private static ApiException invalid(String message) {
        return ApiException.invalidFields(Map.of("bbox", message));
    }
}
