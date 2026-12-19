package com.eventora.catalog;

import com.eventora.catalog.CatalogDtos.EventCategoryDetailDto;
import com.eventora.catalog.CatalogDtos.EventCategoryDto;
import com.eventora.catalog.CatalogDtos.SuggestedServiceDto;
import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.common.exception.ApiException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only access to event types and vendor categories. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CatalogService {

    private final EventCategoryRepository eventCategories;
    private final VendorCategoryRepository vendorCategories;
    private final SuggestedServiceRepository suggestedServices;

    public List<EventCategoryDto> eventCategories(EventGroup group) {
        List<EventCategory> result = group == null
                ? eventCategories.findAllByActiveTrueOrderBySortOrderAsc()
                : eventCategories.findAllByGroupAndActiveTrueOrderBySortOrderAsc(group);
        return result.stream().map(EventCategoryDto::from).toList();
    }

    public List<EventCategoryDto> trendingEventCategories() {
        return eventCategories.findAllByTrendingTrueAndActiveTrueOrderBySortOrderAsc().stream()
                .map(EventCategoryDto::from)
                .toList();
    }

    public EventCategoryDetailDto eventCategory(String code) {
        EventCategory category = eventCategories.findByCodeAndActiveTrue(code)
                .orElseThrow(() -> ApiException.notFound("Event category '" + code + "'"));
        List<SuggestedServiceDto> services = suggestedServices
                .findAllByEventCategoryIdOrderBySortOrderAsc(category.getId()).stream()
                .map(SuggestedServiceDto::from)
                .toList();
        return new EventCategoryDetailDto(EventCategoryDto.from(category), services, true);
    }

    public List<VendorCategoryDto> vendorCategories() {
        return vendorCategories.findAllByActiveTrueOrderBySortOrderAsc().stream()
                .map(VendorCategoryDto::from)
                .toList();
    }
}
