package com.eventora.vendor;

import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.config.GeocodingProperties;
import com.eventora.user.UserStatus;
import com.eventora.vendor.VendorDtos.ComparedPackageDto;
import com.eventora.vendor.VendorDtos.PackageCardDto;
import com.eventora.vendor.VendorDtos.VendorCardDto;
import com.eventora.vendor.VendorDtos.VendorDashboardDto;
import com.eventora.vendor.VendorDtos.VendorDetailDto;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public vendor search, vendor profiles, package comparison and the vendor's own profile summary. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class VendorService {

    /** The comparison page shows at most this many packages side by side. */
    public static final int MAX_COMPARE = 3;

    private final VendorProfileRepository vendorProfiles;
    private final ServicePackageRepository packages;
    private final GeocodingProperties geocoding;

    public PageResponse<VendorCardDto> search(VendorSearchCriteria criteria, VendorSort sort, int page, int size) {
        var result = vendorProfiles.findAll(VendorSpecifications.forSearch(criteria), PageRequest.of(page, size, sort.toSort()));
        return PageResponse.of(result, VendorCardDto::from);
    }

    public List<VendorCardDto> featured() {
        return vendorProfiles.findTop8ByVerificationStatusAndUserStatusAndFeaturedTrueOrderByBusinessNameAsc(
                        VerificationStatus.APPROVED, UserStatus.ACTIVE)
                .stream()
                .map(VendorCardDto::from)
                .toList();
    }

    /** The cheapest fixed-price packages from listed vendors. */
    public List<PackageCardDto> budgetPackages(int limit) {
        return packages.findCheapest(VerificationStatus.APPROVED, PriceUnit.FIXED, Limit.of(limit)).stream()
                .map(PackageCardDto::from)
                .toList();
    }

    /**
     * The public profile of a listed vendor. Pending, rejected and suspended vendors, and vendors whose
     * account is suspended, are "not found".
     * The location is left out while geocoding is off, even one looked up while it was on.
     */
    public VendorDetailDto detail(String slug) {
        VendorProfile vendor = findApproved(slug);
        return VendorDetailDto.from(vendor, geocoding.enabled() ? VendorLocationDto.shownFor(vendor) : null);
    }

    /** A listed vendor by slug (ignoring case), or 404: approved, and its account not suspended. */
    public VendorProfile findApproved(String slug) {
        String normalised = slug == null ? "" : slug.trim().toLowerCase(Locale.ROOT);
        return vendorProfiles.findBySlug(normalised)
                .filter(VendorProfile::isListed)
                .orElseThrow(() -> ApiException.notFound("Vendor"));
    }

    /**
     * Side-by-side data for 1 to {@value #MAX_COMPARE} packages, in the order asked for. Duplicate
     * ids count once. Every package must be active and belong to a listed vendor.
     */
    public List<ComparedPackageDto> compare(List<Long> ids) {
        List<Long> distinct = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (distinct.isEmpty() || distinct.size() > MAX_COMPARE) {
            throw ApiException.invalidFields(Map.of("ids", "Choose between 1 and " + MAX_COMPARE + " packages to compare."));
        }
        Map<Long, ServicePackage> found = packages.findActiveByIds(distinct, VerificationStatus.APPROVED).stream()
                .collect(Collectors.toMap(ServicePackage::getId, Function.identity()));
        if (found.size() != distinct.size()) {
            throw ApiException.notFound("One or more of these packages");
        }
        return distinct.stream().map(found::get).map(ComparedPackageDto::from).toList();
    }

    public VendorDashboardDto myProfile(Long userId) {
        VendorProfile v = vendorProfiles.findByUserId(userId)
                .orElseThrow(() -> ApiException.notFound("Vendor profile"));
        List<VendorCategoryDto> categories = v.getCategories().stream()
                .sorted(Comparator.comparingInt(c -> c.getSortOrder()))
                .map(VendorCategoryDto::from)
                .toList();
        List<String> areas = v.getServiceAreas().stream().map(VendorServiceArea::getCity).toList();
        return new VendorDashboardDto(v.getBusinessName(), v.getSlug(), v.getTagline(), v.getCity(),
                v.getVerificationStatus(), VendorCategoryDto.from(v.getPrimaryCategory()), categories, areas,
                v.getStartingPrice(), v.getStartingPriceUnit(), v.getServices().size(),
                packages.countByVendorProfileId(v.getId()), v.isDemo());
    }
}
