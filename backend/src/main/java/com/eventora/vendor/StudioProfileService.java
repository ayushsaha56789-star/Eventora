package com.eventora.vendor;

import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.common.exception.ApiException;
import com.eventora.vendor.StudioDtos.VendorProfileFormDto;
import com.eventora.vendor.StudioDtos.VendorProfileRequest;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The vendor's own business profile (docs/PHASE5_API.md, section 1). The profile row carries a
 * version, so a save made from an older copy of the form is refused instead of quietly undoing a
 * newer one.
 */
@Service
@RequiredArgsConstructor
public class StudioProfileService {

    public static final int MAX_CATEGORIES = 6;
    public static final int MIN_NAME = 2;

    /** An Indian mobile: 10 digits from 6 to 9, after an optional +91 or 0 (same as the form). */
    private static final Pattern INDIAN_MOBILE = Pattern.compile("^(?:\\+91|0)?([6-9]\\d{9})$");
    private static final Pattern INSTAGRAM_HANDLE = Pattern.compile("^[A-Za-z0-9._]+$");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private final StudioAccess studio;
    private final VendorProfileRepository vendorProfiles;
    private final VendorCategoryRepository vendorCategories;
    private final ServiceOfferingRepository services;

    @Transactional(readOnly = true)
    public VendorProfileFormDto get(Long userId) {
        return VendorProfileFormDto.from(studio.vendor(userId));
    }

    @Transactional
    public VendorProfileFormDto update(Long userId, VendorProfileRequest request) {
        // Locked: a service can't be added under a category this save is removing.
        VendorProfile vendor = studio.lockedVendor(userId);
        if (vendor.getVersion() != request.version()) {
            throw ApiException.conflict("CONCURRENT_UPDATE",
                    "Your profile was changed somewhere else, for example in another tab. Reload it and try again.");
        }

        Map<String, String> errors = new LinkedHashMap<>();
        String businessName = atLeast(request.businessName(), "businessName", errors);
        String city = atLeast(request.city(), "city", errors);
        String phone = phone(request.phone(), errors);
        String website = website(request.website(), errors);
        String instagram = instagram(request.instagram(), errors);
        Set<VendorCategory> categories = categories(vendor, request, errors);
        LocationPrecision precision = locationPrecision(request.locationPrecision(), errors);
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }

        vendor.setBusinessName(businessName);
        vendor.setTagline(blankToNull(request.tagline()));
        vendor.setDescription(blankToNull(request.description()));
        vendor.setCity(city);
        vendor.setAddress(blankToNull(request.address()));
        if (precision != null) {
            vendor.setLocationPrecision(precision);
        }
        vendor.setPhone(phone);
        vendor.setEmail(blankToNull(request.email()));
        vendor.setWebsite(website);
        vendor.setInstagram(instagram);
        vendor.setYearsInBusiness(request.yearsInBusiness());
        vendor.setCancellationPolicy(blankToNull(request.cancellationPolicy()));
        vendor.setPrimaryCategory(categories.iterator().next());
        vendor.getCategories().retainAll(categories);
        vendor.getCategories().addAll(categories);
        reconcileAreas(vendor, city, request.serviceAreas());

        vendorProfiles.saveAndFlush(vendor);
        return VendorProfileFormDto.from(vendor);
    }

    /**
     * The categories asked for, primary first. Each must be a listed category (one the vendor already
     * has also counts, in case it was retired since), and none of the vendor's services may still use
     * one that is being removed.
     */
    private Set<VendorCategory> categories(VendorProfile vendor, VendorProfileRequest request,
                                           Map<String, String> errors) {
        Set<VendorCategory> chosen = new LinkedHashSet<>();
        VendorCategory primary = category(vendor, request.primaryCategory());
        if (primary == null) {
            errors.put("primaryCategory", "Choose one of the listed categories.");
        } else {
            chosen.add(primary);
        }
        List<String> codes = request.categories() == null ? List.of() : request.categories();
        for (int i = 0; i < codes.size(); i++) {
            VendorCategory c = category(vendor, codes.get(i));
            if (c == null) {
                errors.put("categories[" + i + "]", "Choose one of the listed categories.");
            } else {
                chosen.add(c);
            }
        }
        if (chosen.size() > MAX_CATEGORIES) {
            errors.put("categories", "Choose at most " + MAX_CATEGORIES + " categories, including your main one.");
        }
        if (errors.containsKey("primaryCategory") || errors.keySet().stream().anyMatch(k -> k.startsWith("categories"))) {
            return chosen;
        }
        Set<Long> kept = new HashSet<>();
        chosen.forEach(c -> kept.add(c.getId()));
        List<Long> inUse = services.findCategoryIdsInUse(vendor.getId());
        vendor.getCategories().stream()
                .filter(c -> inUse.contains(c.getId()) && !kept.contains(c.getId()))
                .findFirst()
                .ifPresent(c -> errors.put("categories", "One of your services is listed under “" + c.getName()
                        + "”. Move that service to another category or delete it first."));
        return chosen;
    }

    private VendorCategory category(VendorProfile vendor, String code) {
        if (code == null || code.isBlank()) {
            return null;
        }
        String wanted = code.trim().toLowerCase(Locale.ROOT);
        return vendor.getCategories().stream()
                .filter(c -> c.getCode().equals(wanted))
                .findFirst()
                .or(() -> vendorCategories.findByCodeAndActiveTrue(wanted))
                .orElse(null);
    }

    /**
     * The stored service areas are the base city plus the cities asked for. Rows for cities that
     * stay are kept (with the new spelling), so the unique key on (vendor, lower(city)) is never hit.
     */
    private static void reconcileAreas(VendorProfile vendor, String baseCity, List<String> requested) {
        Map<String, String> wanted = new LinkedHashMap<>();
        wanted.put(baseCity.toLowerCase(Locale.ROOT), baseCity);
        if (requested != null) {
            requested.stream()
                    .filter(Objects::nonNull)
                    .map(a -> WHITESPACE.matcher(a.trim()).replaceAll(" "))
                    .filter(a -> !a.isEmpty())
                    .forEach(a -> wanted.putIfAbsent(a.toLowerCase(Locale.ROOT), a));
        }
        List<VendorServiceArea> stale = new ArrayList<>();
        for (VendorServiceArea area : vendor.getServiceAreas()) {
            String spelling = wanted.remove(area.getCity().toLowerCase(Locale.ROOT));
            if (spelling == null) {
                stale.add(area);
            } else if (!spelling.equals(area.getCity())) {
                area.setCity(spelling);
            }
        }
        vendor.getServiceAreas().removeAll(stale);
        wanted.values().forEach(vendor::addServiceArea);
    }

    private static String atLeast(String value, String field, Map<String, String> errors) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.length() < MIN_NAME) {
            errors.put(field, "Use at least " + MIN_NAME + " characters.");
        }
        return trimmed;
    }

    /** {@code +91 98765 43210} and {@code 098765 43210} are stored as {@code 9876543210}. */
    private static String phone(String value, Map<String, String> errors) {
        String compact = value == null ? "" : WHITESPACE.matcher(value).replaceAll("");
        if (compact.isEmpty()) {
            return null;
        }
        Matcher m = INDIAN_MOBILE.matcher(compact);
        if (!m.matches()) {
            errors.put("phone", "Enter a 10-digit Indian mobile number, for example 98765 43210.");
            return null;
        }
        return m.group(1);
    }

    private static String website(String value, Map<String, String> errors) {
        String trimmed = blankToNull(value);
        if (trimmed == null) {
            return null;
        }
        boolean ok = trimmed.regionMatches(true, 0, "https://", 0, 8) && !WHITESPACE.matcher(trimmed).find();
        if (ok) {
            try {
                URI uri = new URI(trimmed);
                ok = "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getHost().contains(".");
            } catch (URISyntaxException e) {
                ok = false;
            }
        }
        if (!ok) {
            errors.put("website", "Enter a full address that starts with https://");
            return null;
        }
        return trimmed;
    }

    private static String instagram(String value, Map<String, String> errors) {
        String handle = value == null ? "" : value.trim().replaceFirst("^@+", "");
        if (handle.isEmpty()) {
            return null;
        }
        if (!INSTAGRAM_HANDLE.matcher(handle).matches()) {
            errors.put("instagram", "Use letters, numbers, dots and underscores only.");
            return null;
        }
        return handle;
    }

    /** {@code AREA} or {@code EXACT}, in any case. Left out (or blank), the current choice stays. */
    private static LocationPrecision locationPrecision(String value, Map<String, String> errors) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocationPrecision.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            errors.put("locationPrecision", "Choose AREA (a rough area) or EXACT (the exact spot).");
            return null;
        }
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
