package com.eventora.catalog;

import java.math.BigDecimal;
import java.util.List;

/** Response shapes for the catalogue endpoints. */
public final class CatalogDtos {

    private CatalogDtos() {}

    public record EventCategoryDto(String code, EventGroup group, String name, String description,
                                   String icon, String imageUrl, boolean trending) {
        public static EventCategoryDto from(EventCategory c) {
            return new EventCategoryDto(c.getCode(), c.getGroup(), c.getName(), c.getDescription(),
                    c.getIcon(), c.getImageUrl(), c.isTrending());
        }
    }

    public record VendorCategoryDto(String code, String name, String description, String icon, String imageUrl) {
        public static VendorCategoryDto from(VendorCategory c) {
            return new VendorCategoryDto(c.getCode(), c.getName(), c.getDescription(), c.getIcon(), c.getImageUrl());
        }
    }

    public record SuggestedServiceDto(VendorCategoryDto vendorCategory, boolean essential,
                                      BigDecimal defaultBudgetPercent) {
        public static SuggestedServiceDto from(SuggestedService s) {
            return new SuggestedServiceDto(VendorCategoryDto.from(s.getVendorCategory()), s.isEssential(),
                    s.getDefaultBudgetPercent());
        }
    }

    /**
     * One event type with its suggested services. {@code budgetSplitIsEstimate} is always true:
     * the percentages are sample estimates, not quotes.
     */
    public record EventCategoryDetailDto(EventCategoryDto category, List<SuggestedServiceDto> suggestedServices,
                                         boolean budgetSplitIsEstimate) {}
}
