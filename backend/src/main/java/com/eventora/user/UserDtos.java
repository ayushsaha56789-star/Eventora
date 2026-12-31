package com.eventora.user;

import com.eventora.common.validation.PlainText;
import com.eventora.vendor.VerificationStatus;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Response and request bodies for the signed-in user's own account. */
public final class UserDtos {

    private UserDtos() {}

    /** Returned after login and registration. {@code demo} marks a DEMO DATA account. */
    public record UserSummaryDto(Long id, String email, String fullName, Role role, String preferredLanguage,
                                 boolean demo) {
        public static UserSummaryDto from(User u) {
            return new UserSummaryDto(u.getId(), u.getEmail(), u.getFullName(), u.getRole(), u.getPreferredLanguage(),
                    u.isDemo());
        }
    }

    /**
     * Full account view. Exactly one of {@code customer} / {@code vendor} is present (none for admins).
     * {@code emailNotifications} is the user's choice; {@code emailAvailable} says whether this server
     * sends emails at all (it is set up to use a mail server).
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record UserProfileDto(Long id, String email, String fullName, String phone, Role role,
                                 String preferredLanguage, boolean demo, CustomerPart customer, VendorPart vendor,
                                 boolean emailNotifications, boolean emailAvailable) {}

    public record CustomerPart(String city) {}

    /** {@code upiId}: where the vendor takes UPI payments, or null (never set on demo accounts). */
    public record VendorPart(String businessName, String slug, String city, VerificationStatus verificationStatus,
                             String primaryCategoryCode, String upiId) {}

    /**
     * Partial update: only non-null fields change. An empty {@code phone} clears it.
     * {@code emailNotifications} turns the notification emails on or off.
     * {@code city} applies to customers only (a vendor's city is part of the vendor profile).
     * {@code upiId} applies to vendors only, not demo ones: name@handle; an empty one removes it.
     */
    public record UpdateProfileRequest(
            @Size(min = 1, max = 120, message = "Use 1 to 120 characters.")
            @Pattern(regexp = ".*\\S.*", message = "Enter your name.") @PlainText(lines = false) String fullName,
            @Pattern(regexp = "^$|^[+0-9 ()-]{7,20}$", message = "Enter a valid phone number.") String phone,
            @Size(max = 80, message = "Use at most 80 characters.") @PlainText(lines = false) String city,
            @Pattern(regexp = "^(en|hi)$", message = "Language must be en or hi.") String preferredLanguage,
            Boolean emailNotifications,
            @Pattern(regexp = UPI_ID_OR_EMPTY, message = "Enter a UPI ID such as name@okaxis.") String upiId) {}

    /** A UPI ID (name@handle), or empty. The database keeps the same rule, in lower case. */
    public static final String UPI_ID_OR_EMPTY = "^$|^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9]{2,32}$";
}
