package com.eventora.vendor;

import com.eventora.common.exception.ApiException;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Normalised search filters. Blank text becomes null (no filter).
 *
 * <p>Price and guest filters are checked against one package: a vendor matches when it has at least
 * one active package whose price is inside the range and whose guest limits allow {@code guests}.
 * When {@code guests} is given, a per-guest price is compared as price × guests; other prices are
 * compared as listed.
 */
public record VendorSearchCriteria(String q, String category, String eventType, String city,
                                   BigDecimal minPrice, BigDecimal maxPrice, Integer guests, BigDecimal minRating) {

    /** Text-only criteria (the Phase 1 filters). */
    public static VendorSearchCriteria of(String q, String category, String eventType, String city) {
        return of(q, category, eventType, city, null, null, null, null);
    }

    /** @throws ApiException VALIDATION_FAILED when {@code minPrice} is greater than {@code maxPrice} */
    public static VendorSearchCriteria of(String q, String category, String eventType, String city,
                                          BigDecimal minPrice, BigDecimal maxPrice, Integer guests, BigDecimal minRating) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (minPrice != null && maxPrice != null && minPrice.compareTo(maxPrice) > 0) {
            errors.put("minPrice", "The minimum price cannot be more than the maximum price.");
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        // A minimum rating of 0 means "any rating", which must not hide vendors that have no reviews yet.
        BigDecimal rating = minRating != null && minRating.signum() > 0 ? minRating : null;
        return new VendorSearchCriteria(clean(q), code(category), code(eventType), clean(city),
                minPrice, maxPrice, guests, rating);
    }

    boolean filtersPackages() {
        return minPrice != null || maxPrice != null || guests != null;
    }

    private static String clean(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String code(String value) {
        String cleaned = clean(value);
        return cleaned == null ? null : cleaned.toLowerCase(Locale.ROOT);
    }
}
