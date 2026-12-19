package com.eventora.catalog;

import com.eventora.catalog.CatalogDtos.EventCategoryDetailDto;
import com.eventora.catalog.CatalogDtos.EventCategoryDto;
import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/categories")
@RequiredArgsConstructor
@Tag(name = "Catalogue", description = "Event types and vendor categories (public)")
public class CatalogController {

    private final CatalogService catalog;

    @GetMapping("/events")
    @Operation(summary = "List event categories, optionally for one group")
    public ApiResponse<List<EventCategoryDto>> eventCategories(@RequestParam(required = false) EventGroup group) {
        return ApiResponse.ok(catalog.eventCategories(group));
    }

    @GetMapping("/events/{code}")
    @Operation(summary = "One event category with its suggested services and sample budget split")
    public ApiResponse<EventCategoryDetailDto> eventCategory(@PathVariable String code) {
        return ApiResponse.ok(catalog.eventCategory(code));
    }

    @GetMapping("/vendors")
    @Operation(summary = "List vendor (service) categories")
    public ApiResponse<List<VendorCategoryDto>> vendorCategories() {
        return ApiResponse.ok(catalog.vendorCategories());
    }
}
