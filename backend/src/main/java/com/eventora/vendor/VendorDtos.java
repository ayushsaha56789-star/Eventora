package com.eventora.vendor;

import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;

/** Response shapes for vendor and package endpoints. Public shapes use slugs, not numeric vendor ids. */
public final class VendorDtos {

    private VendorDtos() {}

    /**
     * A vendor in search results and on the homepage. {@code ratingAvg} is null until the vendor
     * has published reviews; {@code demo} marks DEMO DATA.
     */
    public record VendorCardDto(String slug, String businessName, String tagline, String city,
                                VendorCategoryDto primaryCategory, BigDecimal startingPrice,
                                PriceUnit startingPriceUnit, boolean featured, BigDecimal ratingAvg,
                                int reviewCount, String coverImageUrl, boolean demo) {
        public static VendorCardDto from(VendorProfile v) {
            return new VendorCardDto(v.getSlug(), v.getBusinessName(), v.getTagline(), v.getCity(),
                    VendorCategoryDto.from(v.getPrimaryCategory()), v.getStartingPrice(), v.getStartingPriceUnit(),
                    v.isFeatured(), v.getRatingAvg(), v.getReviewCount(), v.getCoverImageUrl(), v.isDemo());
        }
    }

    public record PackageVendorDto(String slug, String businessName, String city, VendorCategoryDto category,
                                   boolean demo) {}

    /** A package card, for example in the homepage "budget-friendly packages" section. */
    public record PackageCardDto(Long id, String name, BigDecimal price, PriceUnit priceUnit, Integer minGuests,
                                 Integer maxGuests, List<String> inclusions, PackageVendorDto vendor, boolean demo) {
        public static PackageCardDto from(ServicePackage p) {
            VendorProfile v = p.getService().getVendorProfile();
            PackageVendorDto vendor = new PackageVendorDto(v.getSlug(), v.getBusinessName(), v.getCity(),
                    VendorCategoryDto.from(v.getPrimaryCategory()), v.isDemo());
            return new PackageCardDto(p.getId(), p.getName(), p.getPrice(), p.getPriceUnit(), p.getMinGuests(),
                    p.getMaxGuests(), List.copyOf(p.getInclusions()), vendor, p.isDemo());
        }
    }

    /** A package with everything shown on the vendor page. Guest limits and duration are null when not set. */
    public record PackageDto(Long id, String name, String description, BigDecimal price, PriceUnit priceUnit,
                             Integer minGuests, Integer maxGuests, BigDecimal durationHours, List<String> inclusions,
                             String extraCharges, String cancellationPolicy, boolean demo) {
        public static PackageDto from(ServicePackage p) {
            return new PackageDto(p.getId(), p.getName(), p.getDescription(), p.getPrice(), p.getPriceUnit(),
                    p.getMinGuests(), p.getMaxGuests(), p.getDurationHours(), List.copyOf(p.getInclusions()),
                    p.getExtraCharges(), p.getCancellationPolicy(), p.isDemo());
        }
    }

    /** One of the vendor's services with its active packages, cheapest first. */
    public record ServiceDto(Long id, String title, String description, VendorCategoryDto category,
                             List<PackageDto> packages) {
        public static ServiceDto from(ServiceOffering s) {
            List<PackageDto> active = s.getPackages().stream()
                    .filter(ServicePackage::isActive)
                    .map(PackageDto::from)
                    .toList();
            return new ServiceDto(s.getId(), s.getTitle(), s.getDescription(),
                    VendorCategoryDto.from(s.getVendorCategory()), active);
        }
    }

    /**
     * The public vendor profile. The vendor's phone number and email address are not part of it:
     * customers reach vendors through booking requests (Phase 3), so contact details stay private.
     * {@code ratingAvg} is null until there are published reviews (Phase 5). {@code location} is
     * null unless the vendor's address has been looked up: rounded to about 1 km unless the vendor
     * chose to show the exact point. The address itself is never part of it.
     */
    public record VendorDetailDto(String slug, String businessName, String tagline, String description, String city,
                                  List<String> serviceAreas, VendorCategoryDto primaryCategory,
                                  List<VendorCategoryDto> categories, Integer yearsInBusiness, String website,
                                  String instagram, BigDecimal startingPrice, PriceUnit startingPriceUnit,
                                  boolean featured, BigDecimal ratingAvg, int reviewCount, String coverImageUrl,
                                  String logoUrl, String cancellationPolicy, List<ServiceDto> services, boolean demo,
                                  VendorLocationDto location) {
        /** {@code location}: as {@link VendorLocationDto#shownFor}, or null to leave it out. */
        public static VendorDetailDto from(VendorProfile v, VendorLocationDto location) {
            List<VendorCategoryDto> categories = v.getCategories().stream()
                    .sorted(Comparator.comparingInt(c -> c.getSortOrder()))
                    .map(VendorCategoryDto::from)
                    .toList();
            List<String> areas = v.getServiceAreas().stream().map(VendorServiceArea::getCity).toList();
            List<ServiceDto> services = v.getServices().stream()
                    .filter(ServiceOffering::isActive)
                    .map(ServiceDto::from)
                    .filter(s -> !s.packages().isEmpty())
                    .toList();
            return new VendorDetailDto(v.getSlug(), v.getBusinessName(), v.getTagline(), v.getDescription(),
                    v.getCity(), areas, VendorCategoryDto.from(v.getPrimaryCategory()), categories,
                    v.getYearsInBusiness(), v.getWebsite(), v.getInstagram(), v.getStartingPrice(),
                    v.getStartingPriceUnit(), v.isFeatured(), v.getRatingAvg(), v.getReviewCount(),
                    v.getCoverImageUrl(), v.getLogoUrl(), v.getCancellationPolicy(), services, v.isDemo(),
                    location);
        }
    }

    /**
     * A column in the package comparison. {@code cancellationPolicy} is the package's own policy, or
     * the vendor's general policy when the package has none.
     */
    public record ComparedPackageDto(Long id, String name, String description, BigDecimal price, PriceUnit priceUnit,
                                     Integer minGuests, Integer maxGuests, BigDecimal durationHours,
                                     List<String> inclusions, String extraCharges, String cancellationPolicy,
                                     String serviceTitle, VendorCategoryDto category, VendorCardDto vendor,
                                     boolean demo) {
        public static ComparedPackageDto from(ServicePackage p) {
            ServiceOffering s = p.getService();
            VendorProfile v = s.getVendorProfile();
            String policy = p.getCancellationPolicy() != null ? p.getCancellationPolicy() : v.getCancellationPolicy();
            return new ComparedPackageDto(p.getId(), p.getName(), p.getDescription(), p.getPrice(), p.getPriceUnit(),
                    p.getMinGuests(), p.getMaxGuests(), p.getDurationHours(), List.copyOf(p.getInclusions()),
                    p.getExtraCharges(), policy, s.getTitle(), VendorCategoryDto.from(s.getVendorCategory()),
                    VendorCardDto.from(v), p.isDemo());
        }
    }

    /** The signed-in vendor's own profile summary (vendor dashboard). */
    public record VendorDashboardDto(String businessName, String slug, String tagline, String city,
                                     VerificationStatus verificationStatus, VendorCategoryDto primaryCategory,
                                     List<VendorCategoryDto> categories, List<String> serviceAreas,
                                     BigDecimal startingPrice, PriceUnit startingPriceUnit, int serviceCount,
                                     long packageCount, boolean demo) {}
}
