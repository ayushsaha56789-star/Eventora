package com.eventora.favourite;

import com.eventora.common.exception.ApiException;
import com.eventora.user.UserService;
import com.eventora.vendor.VendorDtos.VendorCardDto;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VendorService;
import com.eventora.vendor.VerificationStatus;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A customer's saved vendors. Adding and removing are idempotent. Only approved vendors can be
 * added or listed; a vendor that is later suspended drops out of the list but can still be removed.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class FavouriteService {

    /** Keeps one account from filling the table. Far more than anyone plans with. */
    public static final int MAX_FAVOURITES = 200;

    private final FavouriteRepository favourites;
    private final VendorProfileRepository vendorProfiles;
    private final VendorService vendorService;
    private final UserService users;

    public record FavouriteDto(VendorCardDto vendor, Instant savedAt) {}

    public record FavouriteStatusDto(String slug, boolean favourite) {}

    @Transactional(readOnly = true)
    public List<FavouriteDto> list(Long userId) {
        users.requireActive(userId);
        return favourites.findByUserWithVendorStatus(userId, VerificationStatus.APPROVED).stream()
                .map(f -> new FavouriteDto(VendorCardDto.from(f.getVendorProfile()), f.getCreatedAt()))
                .toList();
    }

    public FavouriteStatusDto add(Long userId, String slug) {
        users.requireActive(userId);
        VendorProfile vendor = vendorService.findApproved(slug);
        // One add at a time per customer, so parallel requests can't all pass the count at the cap.
        // Taken before the check below, so a request that waited sees what the other one saved.
        favourites.lockUser(userId);
        if (!favourites.existsByUserIdAndVendorProfileId(userId, vendor.getId())) {
            if (favourites.countByUserId(userId) >= MAX_FAVOURITES) {
                throw ApiException.conflict("FAVOURITES_LIMIT",
                        "You can save up to " + MAX_FAVOURITES + " vendors. Remove one to add another.");
            }
            favourites.insertIfAbsent(userId, vendor.getId());
        }
        return new FavouriteStatusDto(vendor.getSlug(), true);
    }

    public FavouriteStatusDto remove(Long userId, String slug) {
        users.requireActive(userId);
        String normalised = slug == null ? "" : slug.trim().toLowerCase(Locale.ROOT);
        // A vendor that isn't approved answers like one that doesn't exist, unless this customer
        // saved it before (it was approved then), so they can still remove it.
        VendorProfile vendor = vendorProfiles.findBySlug(normalised)
                .filter(v -> v.isApproved() || favourites.existsByUserIdAndVendorProfileId(userId, v.getId()))
                .orElseThrow(() -> ApiException.notFound("Vendor"));
        favourites.deleteByUserAndVendor(userId, vendor.getId());
        return new FavouriteStatusDto(vendor.getSlug(), false);
    }
}
