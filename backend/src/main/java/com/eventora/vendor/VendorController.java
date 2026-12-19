package com.eventora.vendor;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.vendor.VendorDtos.VendorCardDto;
import com.eventora.vendor.VendorDtos.VendorDashboardDto;
import com.eventora.vendor.VendorDtos.VendorDetailDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/vendors")
@RequiredArgsConstructor
@Tag(name = "Vendors", description = "Vendor search and profiles (public) and the vendor's own profile")
public class VendorController {

    private final VendorService vendorService;

    @GetMapping
    @Operation(summary = "Search approved vendors",
            description = """
                    Price and guest filters match vendors with at least one active package that fits both.
                    With `guests`, a per-guest price is compared as price × guests; other prices as listed.
                    `rating` only matches vendors with published reviews.""")
    public ApiResponse<PageResponse<VendorCardDto>> search(
            @Parameter(description = "Text in the business name, tagline or category")
            @RequestParam(required = false) @Size(max = 80) String q,
            @Parameter(description = "Vendor category code, e.g. caterers")
            @RequestParam(required = false) @Size(max = 40) String category,
            @Parameter(description = "Event type code, e.g. wedding: only vendors whose categories suit it")
            @RequestParam(required = false) @Size(max = 40) String eventType,
            @Parameter(description = "Base city or service area")
            @RequestParam(required = false) @Size(max = 80) String city,
            @Parameter(description = "Lowest package price in rupees")
            @RequestParam(required = false) @DecimalMin("0") @DecimalMax("100000000") BigDecimal minPrice,
            @Parameter(description = "Highest package price in rupees")
            @RequestParam(required = false) @DecimalMin("0") @DecimalMax("100000000") BigDecimal maxPrice,
            @Parameter(description = "Number of guests the package must allow")
            @RequestParam(required = false) @Min(1) @Max(100_000) Integer guests,
            @Parameter(description = "Minimum average rating, 0 to 5")
            @RequestParam(required = false) @DecimalMin("0") @DecimalMax("5") BigDecimal rating,
            @Parameter(description = "recommended (default), price_asc, price_desc, rating or newest")
            @RequestParam(required = false) @Size(max = 20) String sort,
            @RequestParam(defaultValue = "0") @Min(0) @Max(10_000) int page,
            @RequestParam(defaultValue = "12") @Min(1) @Max(48) int size) {
        VendorSearchCriteria criteria = VendorSearchCriteria.of(q, category, eventType, city, minPrice, maxPrice, guests, rating);
        return ApiResponse.ok(vendorService.search(criteria, VendorSort.parse(sort), page, size));
    }

    @GetMapping("/{slug}")
    @Operation(summary = "Public profile of an approved vendor",
            description = "Services with active packages, service areas and categories. Phone and email are not included.")
    public ApiResponse<VendorDetailDto> detail(@PathVariable @Size(max = 140) String slug) {
        return ApiResponse.ok(vendorService.detail(slug));
    }

    @GetMapping("/me")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "My vendor profile summary (vendors only)")
    public ApiResponse<VendorDashboardDto> myProfile(AuthUser user) {
        return ApiResponse.ok(vendorService.myProfile(user.id()));
    }
}
