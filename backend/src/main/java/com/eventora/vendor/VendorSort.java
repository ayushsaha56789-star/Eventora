package com.eventora.vendor;

import com.eventora.common.exception.ApiException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.data.domain.Sort;

/**
 * Sort orders for vendor search, sent as {@code sort=price_asc} and so on. Every order ends with
 * the business name and id, so pages never overlap or skip vendors.
 *
 * <p>Price sorts use the vendor's starting price (its cheapest active package). Starting prices
 * can have different units (fixed, per guest, per hour, per day), so the result is a guide, not a
 * like-for-like comparison. Vendors without a price or rating come last.
 */
public enum VendorSort {

    RECOMMENDED(Sort.by(Sort.Order.desc("featured"))),
    PRICE_ASC(Sort.by(Sort.Order.asc("startingPrice").nullsLast())),
    PRICE_DESC(Sort.by(Sort.Order.desc("startingPrice").nullsLast())),
    RATING(Sort.by(Sort.Order.desc("ratingAvg").nullsLast(), Sort.Order.desc("reviewCount"))),
    NEWEST(Sort.by(Sort.Order.desc("createdAt")));

    private final Sort primary;

    VendorSort(Sort primary) {
        this.primary = primary;
    }

    public Sort toSort() {
        return primary.and(Sort.by(Sort.Order.asc("businessName"), Sort.Order.asc("id")));
    }

    public String code() {
        return name().toLowerCase(Locale.ROOT);
    }

    /** Parses {@code price_asc} (any case, dashes allowed). Blank means {@link #RECOMMENDED}. */
    public static VendorSort parse(String value) {
        if (value == null || value.isBlank()) {
            return RECOMMENDED;
        }
        String normalised = value.trim().toUpperCase(Locale.ROOT).replace('-', '_');
        return Arrays.stream(values())
                .filter(s -> s.name().equals(normalised))
                .findFirst()
                .orElseThrow(() -> ApiException.invalidFields(Map.of("sort", "Use one of: " + allowed() + ".")));
    }

    private static String allowed() {
        return Arrays.stream(values()).map(VendorSort::code).collect(Collectors.joining(", "));
    }
}
