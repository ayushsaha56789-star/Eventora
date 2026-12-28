package com.eventora.vendor;

import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import java.util.List;

/** Response shapes for {@code GET /api/vendors/map}. */
public final class VendorMapDtos {

    private VendorMapDtos() {}

    /** One vendor on the map. {@code location} is never null here; {@code demo} marks DEMO DATA. */
    public record VendorPinDto(String slug, String businessName, VendorCategoryDto primaryCategory, String city,
                               VendorLocationDto location, boolean demo) {

        /** The pin for this vendor, or null when it has no location to show. */
        public static VendorPinDto from(VendorProfile v) {
            VendorLocationDto location = VendorLocationDto.shownFor(v);
            if (location == null) {
                return null;
            }
            return new VendorPinDto(v.getSlug(), v.getBusinessName(), VendorCategoryDto.from(v.getPrimaryCategory()),
                    v.getCity(), location, v.isDemo());
        }
    }

    /**
     * The pins inside the area, at most {@value VendorMapService#MAX_PINS}. {@code truncated} is true
     * when more vendors matched: the map should ask the visitor to zoom in.
     */
    public record VendorMapDto(List<VendorPinDto> pins, boolean truncated) {}
}
