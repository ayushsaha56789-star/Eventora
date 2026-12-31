package com.eventora.vendor;

import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.catalog.VendorCategory;
import com.eventora.common.validation.PlainText;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

/** The vendor's own business profile, services and packages (docs/PHASE5_API.md, sections 1 and 3). */
public final class StudioDtos {

    private StudioDtos() {
    }

    // ---- Business profile ----

    /**
     * The full profile as its vendor edits it. {@code address}, {@code phone} and {@code email} are
     * private: they are never on the public profile. {@code serviceAreas} leaves out the base city.
     * {@code locationPrecision} is how the point looked up from the address is shown on maps.
     */
    public record VendorProfileFormDto(String slug, VerificationStatus verificationStatus, String businessName,
                                       String tagline, String description, String city, String address,
                                       LocationPrecision locationPrecision, String phone, String email, String website, String instagram,
                                       Integer yearsInBusiness, VendorCategoryDto primaryCategory,
                                       List<VendorCategoryDto> categories, List<String> serviceAreas,
                                       String cancellationPolicy, String coverImageUrl, boolean demo,
                                       long version, Instant updatedAt) {
        static VendorProfileFormDto from(VendorProfile v) {
            List<VendorCategoryDto> categories = v.getCategories().stream()
                    .sorted(Comparator.comparingInt(VendorCategory::getSortOrder))
                    .map(VendorCategoryDto::from)
                    .toList();
            List<String> areas = v.getServiceAreas().stream()
                    .map(VendorServiceArea::getCity)
                    .filter(city -> !city.equalsIgnoreCase(v.getCity()))
                    .toList();
            return new VendorProfileFormDto(v.getSlug(), v.getVerificationStatus(), v.getBusinessName(),
                    v.getTagline(), v.getDescription(), v.getCity(), v.getAddress(), v.getLocationPrecision(),
                    v.getPhone(), v.getEmail(),
                    v.getWebsite(), v.getInstagram(), v.getYearsInBusiness(),
                    VendorCategoryDto.from(v.getPrimaryCategory()), categories, areas, v.getCancellationPolicy(),
                    v.getCoverImageUrl(), v.isDemo(), v.getVersion(), v.getUpdatedAt());
        }
    }

    /**
     * Categories are codes; {@code categories} includes {@code primaryCategory}. {@code locationPrecision}
     * ({@code AREA} or {@code EXACT}) is optional: left out, the vendor's current choice stays.
     */
    public record VendorProfileRequest(
            @NotBlank(message = "Enter your business name.") @Size(max = 120, message = "Use at most 120 characters.")
            @PlainText(lines = false) String businessName,
            @Size(max = 160, message = "Use at most 160 characters.") @PlainText(lines = false)
            String tagline,
            @Size(max = 4000, message = "Use at most 4000 characters.") @PlainText String description,
            @NotBlank(message = "Enter your base city.") @Size(max = 80, message = "Use at most 80 characters.")
            @PlainText(lines = false) String city,
            @Size(max = 300, message = "Use at most 300 characters.") @PlainText String address,
            @Size(max = 20, message = "Use at most 20 characters.") String phone,
            @Email(message = "Enter a valid email address.") @Size(max = 254, message = "Use at most 254 characters.")
            @PlainText(lines = false) String email,
            @Size(max = 300, message = "Use at most 300 characters.") @PlainText(lines = false) String website,
            @Size(max = 100, message = "Use at most 100 characters.") String instagram,
            @Min(value = 0, message = "Use 0 to 100.") @Max(value = 100, message = "Use 0 to 100.")
            Integer yearsInBusiness,
            @NotBlank(message = "Choose your main category.") @Size(max = 40) String primaryCategory,
            @Size(max = 6, message = "Choose at most 6 categories.")
            List<@NotBlank(message = "Choose a category.") @Size(max = 40) String> categories,
            @Size(max = 20, message = "List at most 20 cities.")
            List<@Size(max = 80, message = "Use at most 80 characters for a city.") @PlainText(lines = false) String>
                    serviceAreas,
            @Size(max = 2000, message = "Use at most 2000 characters.") @PlainText String cancellationPolicy,
            @NotNull(message = "Reload the profile and try again.") Long version,
            String locationPrecision) {
    }

    // ---- Services and packages ----

    /** A package as its vendor sees it, paused ones included. */
    public record MyPackageDto(Long id, String name, String description, BigDecimal price, PriceUnit priceUnit,
                               Integer minGuests, Integer maxGuests, BigDecimal durationHours,
                               List<String> inclusions, String extraCharges, String cancellationPolicy,
                               boolean demo, boolean active) {
        static MyPackageDto from(ServicePackage p) {
            return new MyPackageDto(p.getId(), p.getName(), p.getDescription(), p.getPrice(), p.getPriceUnit(),
                    p.getMinGuests(), p.getMaxGuests(), p.getDurationHours(), List.copyOf(p.getInclusions()),
                    p.getExtraCharges(), p.getCancellationPolicy(), p.isDemo(), p.isActive());
        }
    }

    /** One of the vendor's services with all its packages, cheapest first. */
    public record MyServiceDto(Long id, String title, String description, VendorCategoryDto category,
                               boolean active, List<MyPackageDto> packages) {
        static MyServiceDto from(ServiceOffering s, List<ServicePackage> packages) {
            return new MyServiceDto(s.getId(), s.getTitle(), s.getDescription(),
                    VendorCategoryDto.from(s.getVendorCategory()), s.isActive(),
                    packages.stream().map(MyPackageDto::from).toList());
        }
    }

    public record ServiceRequest(
            @NotBlank(message = "Enter a title.") @Size(max = 120, message = "Use at most 120 characters.")
            @PlainText(lines = false) String title,
            @Size(max = 2000, message = "Use at most 2000 characters.") @PlainText String description,
            @NotBlank(message = "Choose a category.") @Size(max = 40) String categoryCode,
            @NotNull(message = "Say whether the service is active.") Boolean active) {
    }

    public record PackageRequest(
            @NotNull(message = "Choose a service.") Long serviceId,
            @NotBlank(message = "Enter a name.") @Size(max = 120, message = "Use at most 120 characters.")
            @PlainText(lines = false) String name,
            @Size(max = 2000, message = "Use at most 2000 characters.") @PlainText String description,
            @NotNull(message = "Enter a price.")
            @DecimalMin(value = "1", message = "Use ₹1 to ₹10,00,00,000.")
            @DecimalMax(value = "100000000", message = "Use ₹1 to ₹10,00,00,000.")
            @Digits(integer = 9, fraction = 2, message = "Use at most 2 decimal places.") BigDecimal price,
            @NotNull(message = "Choose how the price is counted.") PriceUnit priceUnit,
            @Min(value = 1, message = "Use 1 to 100,000.") @Max(value = 100_000, message = "Use 1 to 100,000.")
            Integer minGuests,
            @Min(value = 1, message = "Use 1 to 100,000.") @Max(value = 100_000, message = "Use 1 to 100,000.")
            Integer maxGuests,
            @DecimalMin(value = "0.5", message = "Use 0.5 to 999.5 hours.")
            @DecimalMax(value = "999.5", message = "Use 0.5 to 999.5 hours.") BigDecimal durationHours,
            @Size(max = 20, message = "List at most 20 inclusions.")
            List<@Size(max = 120, message = "Use at most 120 characters.") @PlainText(lines = false) String> inclusions,
            @Size(max = 1000, message = "Use at most 1000 characters.") @PlainText String extraCharges,
            @Size(max = 2000, message = "Use at most 2000 characters.") @PlainText String cancellationPolicy,
            @NotNull(message = "Say whether the package is active.") Boolean active) {
    }
}
