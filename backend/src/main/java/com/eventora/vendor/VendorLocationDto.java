package com.eventora.vendor;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Where a vendor is, as the public sees it (see docs/API.md, "Vendor location"). {@code EXACT} is the
 * point itself; {@code AREA} is rounded to {@value #AREA_SCALE} decimal places (0.01 degree, about
 * 1 km), so the stored coordinates of a home business never leave the server.
 */
public record VendorLocationDto(BigDecimal latitude, BigDecimal longitude, LocationPrecision precision) {

    /** Decimal places an {@code AREA} location keeps. SQL rounds the same way (half away from zero). */
    public static final int AREA_SCALE = 2;

    /**
     * The location to show for these coordinates, or null when any part is missing: without a
     * precision nothing is shown, not even rounded.
     */
    public static VendorLocationDto of(BigDecimal latitude, BigDecimal longitude, LocationPrecision precision) {
        if (latitude == null || longitude == null || precision == null) {
            return null;
        }
        if (precision == LocationPrecision.EXACT) {
            return new VendorLocationDto(latitude, longitude, LocationPrecision.EXACT);
        }
        return new VendorLocationDto(round(latitude), round(longitude), LocationPrecision.AREA);
    }

    /**
     * The vendor's location, or null when it has none, or when it was looked up for an address the
     * vendor has since changed (the old place is not shown while the new one is looked up).
     */
    public static VendorLocationDto shownFor(VendorProfile v) {
        if (!LocationQuery.isCurrent(v)) {
            return null;
        }
        return of(v.getLatitude(), v.getLongitude(), v.getLocationPrecision());
    }

    static BigDecimal round(BigDecimal value) {
        return value.setScale(AREA_SCALE, RoundingMode.HALF_UP);
    }
}
