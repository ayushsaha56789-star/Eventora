package com.eventora.vendor;

import com.eventora.config.GeocodingProperties;
import com.eventora.vendor.VendorMapDtos.VendorMapDto;
import com.eventora.vendor.VendorMapDtos.VendorPinDto;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Root;
import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Vendor pins for a map area (B5). Only approved vendors with a location to show, and none while
 * geocoding is off.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class VendorMapService {

    /** The most pins one answer holds. */
    public static final int MAX_PINS = 200;

    private final VendorProfileRepository vendorProfiles;
    private final GeocodingProperties geocoding;

    /**
     * Vendors matching the search filters whose shown location is inside the area, recommended
     * first. The area is compared with the location as it is shown (rounded for {@code AREA}), never
     * with the stored point, so a small area cannot be used to find where a home business is.
     *
     * <p>With geocoding off there are no pins, even for locations looked up while it was on: turning
     * it off stops showing them, not only looking new ones up.
     */
    public VendorMapDto pins(VendorSearchCriteria criteria, BoundingBox box) {
        if (!geocoding.enabled()) {
            return new VendorMapDto(List.of(), false);
        }
        Specification<VendorProfile> spec = VendorSpecifications.forSearch(criteria).and(shownInside(box));
        List<VendorProfile> found = vendorProfiles.findBy(spec,
                q -> q.sortBy(VendorSort.RECOMMENDED.toSort()).limit(MAX_PINS + 1).all());
        // The query already left out vendors without a current location; the check stays as a guard.
        List<VendorPinDto> pins = found.stream()
                .limit(MAX_PINS)
                .map(VendorPinDto::from)
                .filter(Objects::nonNull)
                .toList();
        return new VendorMapDto(pins, found.size() > MAX_PINS);
    }

    /**
     * The vendor has a location looked up from its current address (as {@link LocationQuery#isCurrent}),
     * and its shown point is inside the area (edges included).
     */
    static Specification<VendorProfile> shownInside(BoundingBox box) {
        return (root, query, cb) -> cb.and(
                cb.isNotNull(root.get("latitude")),
                cb.isNotNull(root.get("longitude")),
                cb.equal(root.get("geocodeQueryHash"), addressHash(root, cb)),
                cb.between(shown(root, cb, "latitude"), box.south(), box.north()),
                cb.between(shown(root, cb, "longitude"), box.west(), box.east()));
    }

    /** {@link LocationQuery#hash} in SQL: SHA-256 (hex) of the address, a line break and the city. */
    private static Expression<String> addressHash(Root<VendorProfile> root, CriteriaBuilder cb) {
        Expression<String> address = root.get("address");
        Expression<String> text = cb.concat(cb.concat(address, cb.literal("\n")), root.<String>get("city"));
        Expression<byte[]> bytes = cb.function("convert_to", byte[].class, text, cb.literal("UTF8"));
        return cb.function("encode", String.class, cb.function("sha256", byte[].class, bytes), cb.literal("hex"));
    }

    /** The coordinate as {@link VendorLocationDto#of} shows it: itself for EXACT, else rounded to 0.01. */
    private static Expression<BigDecimal> shown(Root<VendorProfile> root, CriteriaBuilder cb, String attribute) {
        Expression<BigDecimal> stored = root.get(attribute);
        Expression<BigDecimal> rounded = cb.function("round", BigDecimal.class, stored,
                cb.literal(VendorLocationDto.AREA_SCALE));
        return cb.<BigDecimal>selectCase()
                .when(cb.equal(root.get("locationPrecision"), LocationPrecision.EXACT), stored)
                .otherwise(rounded);
    }
}
