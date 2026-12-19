package com.eventora.vendor;

import com.eventora.catalog.VendorCategory;
import com.eventora.common.web.Slugs;
import com.eventora.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Creates the vendor profile for a newly registered vendor (status PENDING until an admin approves it). */
@Component
@RequiredArgsConstructor
public class VendorOnboarding {

    private final VendorProfileRepository vendorProfiles;

    @Transactional
    public VendorProfile createProfile(User user, String businessName, String city, VendorCategory primaryCategory) {
        VendorProfile profile = new VendorProfile(user, primaryCategory, businessName, uniqueSlug(businessName, city), city);
        profile.addServiceArea(city);
        profile.setEmail(user.getEmail());
        return vendorProfiles.save(profile);
    }

    /** {@code business-name-city}, with {@code -2}, {@code -3}… appended if it is already taken. */
    public String uniqueSlug(String businessName, String city) {
        String base = Slugs.slugify(businessName + " " + city);
        if (base.isEmpty()) {
            base = "vendor";
        }
        if (Slugs.RESERVED.contains(base)) {
            base = base + "-vendor";
        }
        String candidate = base;
        for (int n = 2; vendorProfiles.existsBySlug(candidate); n++) {
            candidate = base + "-" + n;
        }
        return candidate;
    }
}
