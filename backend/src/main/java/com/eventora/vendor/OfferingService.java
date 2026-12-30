package com.eventora.vendor;

import com.eventora.catalog.VendorCategory;
import com.eventora.common.exception.ApiException;
import com.eventora.vendor.StudioDtos.MyPackageDto;
import com.eventora.vendor.StudioDtos.MyServiceDto;
import com.eventora.vendor.StudioDtos.PackageRequest;
import com.eventora.vendor.StudioDtos.ServiceRequest;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The vendor's own services and packages (docs/PHASE5_API.md, section 3). Every change locks the
 * vendor row first, so the limits hold when two changes arrive at once, and then works out the
 * vendor's "starting from" price again.
 */
@Service
@RequiredArgsConstructor
public class OfferingService {

    public static final int MAX_SERVICES = 20;
    public static final int MAX_PACKAGES = 12;
    private static final int MIN_NAME = 2;
    private static final BigDecimal TWO = BigDecimal.valueOf(2);

    private final StudioAccess studio;
    private final ServiceOfferingRepository services;
    private final ServicePackageRepository packages;
    private final VendorProfileRepository vendorProfiles;

    @Transactional(readOnly = true)
    public List<MyServiceDto> list(Long userId) {
        Long vendorId = studio.vendorId(userId);
        Map<Long, List<ServicePackage>> byService = packages.findAllMine(vendorId).stream()
                .collect(Collectors.groupingBy(p -> p.getService().getId(), LinkedHashMap::new, Collectors.toList()));
        return services.findMine(vendorId).stream()
                .map(s -> MyServiceDto.from(s, byService.getOrDefault(s.getId(), List.of())))
                .toList();
    }

    // ---- Services ----

    @Transactional
    public MyServiceDto createService(Long userId, ServiceRequest request) {
        VendorProfile vendor = studio.lockedVendor(userId);
        if (services.countByVendorProfileId(vendor.getId()) >= MAX_SERVICES) {
            throw ApiException.conflict("SERVICES_LIMIT", "You can list at most " + MAX_SERVICES
                    + " services. Delete or reuse one to add another.");
        }
        ValidService valid = validate(vendor, request);
        ServiceOffering service = new ServiceOffering(vendor, valid.category(), valid.title(),
                blankToNull(request.description()));
        service.setActive(request.active());
        services.saveAndFlush(service);
        // A new service has no packages yet, so the starting price stays as it is.
        return MyServiceDto.from(service, List.of());
    }

    @Transactional
    public MyServiceDto updateService(Long userId, Long serviceId, ServiceRequest request) {
        VendorProfile vendor = studio.lockedVendor(userId);
        ServiceOffering service = ownService(vendor, serviceId);
        ValidService valid = validate(vendor, request);
        service.setTitle(valid.title());
        service.setDescription(blankToNull(request.description()));
        service.setVendorCategory(valid.category());
        service.setActive(request.active());
        services.saveAndFlush(service);
        refreshStartingPrice(vendor.getId());
        return MyServiceDto.from(service, packages.findByService(service.getId()));
    }

    @Transactional
    public void deleteService(Long userId, Long serviceId) {
        VendorProfile vendor = studio.lockedVendor(userId);
        ServiceOffering service = ownService(vendor, serviceId);
        if (packages.countBookingsOfService(service.getId()) > 0) {
            throw ApiException.conflict("SERVICE_IN_USE", "Bookings refer to a package in this service, so it can't"
                    + " be deleted. Pause it instead: paused services are hidden from customers.");
        }
        services.delete(service);
        services.flush();
        refreshStartingPrice(vendor.getId());
    }

    // ---- Packages ----

    @Transactional
    public MyPackageDto createPackage(Long userId, PackageRequest request) {
        VendorProfile vendor = studio.lockedVendor(userId);
        ServiceOffering service = ownService(vendor, request.serviceId());
        requireRoom(service);
        ServicePackage p = new ServicePackage(request.name(), request.price(), request.priceUnit());
        p.setService(service);
        p.setDemo(vendor.isDemo());
        apply(p, request);
        packages.saveAndFlush(p);
        refreshStartingPrice(vendor.getId());
        return MyPackageDto.from(p);
    }

    @Transactional
    public MyPackageDto updatePackage(Long userId, Long packageId, PackageRequest request) {
        VendorProfile vendor = studio.lockedVendor(userId);
        ServicePackage p = packages.findMine(packageId, vendor.getId())
                .orElseThrow(() -> ApiException.notFound("Package"));
        if (!p.getService().getId().equals(request.serviceId())) {
            ServiceOffering target = ownService(vendor, request.serviceId());
            requireRoom(target);
            p.setService(target);
        }
        apply(p, request);
        packages.saveAndFlush(p);
        refreshStartingPrice(vendor.getId());
        return MyPackageDto.from(p);
    }

    @Transactional
    public void deletePackage(Long userId, Long packageId) {
        VendorProfile vendor = studio.lockedVendor(userId);
        ServicePackage p = packages.findMine(packageId, vendor.getId())
                .orElseThrow(() -> ApiException.notFound("Package"));
        if (packages.countBookings(p.getId()) > 0) {
            throw ApiException.conflict("PACKAGE_IN_USE", "Bookings refer to this package, so it can't be deleted."
                    + " Pause it instead: paused packages are hidden from customers.");
        }
        packages.delete(p);
        packages.flush();
        refreshStartingPrice(vendor.getId());
    }

    // ---- Helpers ----

    /** The vendor's cheapest active package in an active service, or none. Saved without touching the version. */
    private void refreshStartingPrice(Long vendorId) {
        List<ServicePackage> cheapest = packages.findCheapestOfVendor(vendorId, Limit.of(1));
        if (cheapest.isEmpty()) {
            vendorProfiles.updateStartingPrice(vendorId, null, null);
        } else {
            ServicePackage p = cheapest.getFirst();
            vendorProfiles.updateStartingPrice(vendorId, p.getPrice(), p.getPriceUnit());
        }
    }

    private ServiceOffering ownService(VendorProfile vendor, Long serviceId) {
        return services.findMine(serviceId, vendor.getId()).orElseThrow(() -> ApiException.notFound("Service"));
    }

    private void requireRoom(ServiceOffering service) {
        if (packages.countByServiceId(service.getId()) >= MAX_PACKAGES) {
            throw ApiException.conflict("PACKAGES_LIMIT", "A service can have at most " + MAX_PACKAGES
                    + " packages. Delete or reuse one to add another.");
        }
    }

    private record ValidService(String title, VendorCategory category) {
    }

    private static ValidService validate(VendorProfile vendor, ServiceRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        String title = request.title().trim();
        if (title.length() < MIN_NAME) {
            errors.put("title", "Use at least " + MIN_NAME + " characters.");
        }
        String code = request.categoryCode().trim().toLowerCase(Locale.ROOT);
        VendorCategory category = vendor.getCategories().stream()
                .filter(c -> c.getCode().equals(code))
                .findFirst()
                .orElse(null);
        if (category == null) {
            errors.put("categoryCode", "Choose one of your own categories. You can add categories on your profile.");
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        return new ValidService(title, category);
    }

    /** Checks what bean validation can't, then copies the request onto the package. */
    private static void apply(ServicePackage p, PackageRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        String name = request.name().trim();
        if (name.length() < MIN_NAME) {
            errors.put("name", "Use at least " + MIN_NAME + " characters.");
        }
        if (request.minGuests() != null && request.maxGuests() != null && request.minGuests() > request.maxGuests()) {
            errors.put("maxGuests", "Use a number at least as big as the minimum.");
        }
        BigDecimal hours = request.durationHours();
        if (hours != null && hours.multiply(TWO).stripTrailingZeros().scale() > 0) {
            errors.put("durationHours", "Use whole or half hours, for example 4 or 4.5.");
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        p.setName(name);
        p.setDescription(blankToNull(request.description()));
        p.setPrice(request.price());
        p.setPriceUnit(request.priceUnit());
        p.setMinGuests(request.minGuests());
        p.setMaxGuests(request.maxGuests());
        p.setDurationHours(hours == null ? null : hours.stripTrailingZeros().setScale(1));
        p.setInclusions(request.inclusions() == null ? new ArrayList<>() : request.inclusions().stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(i -> !i.isEmpty())
                .distinct()
                .collect(Collectors.toCollection(ArrayList::new)));
        p.setExtraCharges(blankToNull(request.extraCharges()));
        p.setCancellationPolicy(blankToNull(request.cancellationPolicy()));
        p.setActive(request.active());
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
