package com.eventora.vendor;

import com.eventora.common.exception.ApiException;
import com.eventora.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Finds the signed-in vendor's own profile for the studio endpoints (/api/vendors/me/**,
 * /api/services, /api/packages). The account must still be active.
 */
@Component
@RequiredArgsConstructor
public class StudioAccess {

    private final UserService users;
    private final VendorProfileRepository vendorProfiles;

    /** The vendor's profile id. */
    public Long vendorId(Long userId) {
        users.requireActive(userId);
        return vendorProfiles.findIdByUserId(userId).orElseThrow(StudioAccess::missing);
    }

    public VendorProfile vendor(Long userId) {
        users.requireActive(userId);
        return vendorProfiles.findByUserId(userId).orElseThrow(StudioAccess::missing);
    }

    /**
     * The vendor's profile, locked until the transaction ends. Changes that check a limit or work
     * out a figure for the vendor (photos, services, packages, reviews) take this lock first, so two
     * of them at once run one after the other.
     */
    public VendorProfile lockedVendor(Long userId) {
        return lock(vendorId(userId));
    }

    public VendorProfile lock(Long vendorProfileId) {
        return vendorProfiles.lockById(vendorProfileId).orElseThrow(StudioAccess::missing);
    }

    private static ApiException missing() {
        return ApiException.forbidden("VENDOR_PROFILE_MISSING", "Set up your vendor profile first.");
    }
}
