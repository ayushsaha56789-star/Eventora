package com.eventora.home;

import com.eventora.catalog.CatalogDtos.EventCategoryDto;
import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.catalog.CatalogService;
import com.eventora.catalog.EventCategoryRepository;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.user.UserRepository;
import com.eventora.user.UserStatus;
import com.eventora.vendor.ServicePackageRepository;
import com.eventora.vendor.VendorDtos.PackageCardDto;
import com.eventora.vendor.VendorDtos.VendorCardDto;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VendorService;
import com.eventora.vendor.VerificationStatus;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Builds the homepage feed in one call. All numbers are counted from the database. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class HomeService {

    static final int BUDGET_PACKAGES = 8;

    private final CatalogService catalogService;
    private final VendorService vendorService;
    private final EventCategoryRepository eventCategories;
    private final VendorCategoryRepository vendorCategories;
    private final VendorProfileRepository vendorProfiles;
    private final ServicePackageRepository packages;
    private final UserRepository users;

    public HomeFeedDto feed() {
        Stats stats = new Stats(
                vendorProfiles.countByVerificationStatusAndUserStatus(VerificationStatus.APPROVED, UserStatus.ACTIVE),
                vendorProfiles.countServedCities(VerificationStatus.APPROVED),
                eventCategories.countByActiveTrue(),
                vendorCategories.countByActiveTrue(),
                packages.countActive(VerificationStatus.APPROVED));
        return new HomeFeedDto(stats,
                catalogService.eventCategories(null),
                catalogService.trendingEventCategories(),
                catalogService.vendorCategories(),
                vendorService.featured(),
                vendorService.budgetPackages(BUDGET_PACKAGES),
                users.countByDemoTrue() > 0);
    }

    /**
     * {@code demoDataPresent} tells the UI to show the DEMO DATA notice: vendors, packages and
     * prices on this page are fictional samples when it is true.
     */
    public record HomeFeedDto(Stats stats, List<EventCategoryDto> eventCategories,
                              List<EventCategoryDto> trendingEvents, List<VendorCategoryDto> vendorCategories,
                              List<VendorCardDto> featuredVendors, List<PackageCardDto> budgetPackages,
                              boolean demoDataPresent) {}

    /** Live counts: approved vendors, distinct cities they serve, catalogue sizes and active packages. */
    public record Stats(long approvedVendors, long cities, long eventCategories, long vendorCategories,
                        long packages) {}
}
