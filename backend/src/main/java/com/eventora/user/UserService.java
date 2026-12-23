package com.eventora.user;

import com.eventora.common.exception.ApiException;
import com.eventora.config.EmailProperties;
import com.eventora.user.UserDtos.CustomerPart;
import com.eventora.user.UserDtos.UpdateProfileRequest;
import com.eventora.user.UserDtos.UserProfileDto;
import com.eventora.user.UserDtos.VendorPart;
import com.eventora.vendor.VendorProfileRepository;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The signed-in user's own account: view and partial update. */
@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository users;
    private final CustomerProfileRepository customerProfiles;
    private final VendorProfileRepository vendorProfiles;
    private final EmailProperties email;

    /**
     * Loads the account behind a token. Rejects deleted and suspended accounts, so a token issued
     * before a suspension stops working for account endpoints straight away.
     */
    @Transactional(readOnly = true)
    public User requireActive(Long userId) {
        User user = users.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "TOKEN_INVALID",
                        "Your account no longer exists. Please log in again."));
        if (user.isSuspended()) {
            throw ApiException.forbidden("ACCOUNT_SUSPENDED", "This account is suspended. Contact support.");
        }
        return user;
    }

    @Transactional(readOnly = true)
    public UserProfileDto profile(Long userId) {
        return toDto(requireActive(userId));
    }

    @Transactional
    public UserProfileDto update(Long userId, UpdateProfileRequest request) {
        User user = requireActive(userId);
        if (request.city() != null && user.getRole() != Role.CUSTOMER) {
            throw ApiException.invalidFields(Map.of("city",
                    "Vendors change their city in the vendor profile."));
        }
        if (request.fullName() != null) {
            user.setFullName(request.fullName().trim());
        }
        if (request.phone() != null) {
            user.setPhone(request.phone().isBlank() ? null : request.phone().trim());
        }
        if (request.preferredLanguage() != null) {
            user.setPreferredLanguage(request.preferredLanguage());
        }
        if (request.emailNotifications() != null) {
            user.setEmailNotifications(request.emailNotifications());
        }
        if (request.city() != null) {
            String city = request.city().isBlank() ? null : request.city().trim();
            customerProfiles.findByUserId(user.getId())
                    .ifPresentOrElse(p -> p.setCity(city), () -> customerProfiles.save(new CustomerProfile(user, city)));
        }
        return toDto(user);
    }

    private UserProfileDto toDto(User u) {
        CustomerPart customer = null;
        VendorPart vendor = null;
        if (u.getRole() == Role.CUSTOMER) {
            customer = new CustomerPart(customerProfiles.findByUserId(u.getId()).map(CustomerProfile::getCity).orElse(null));
        } else if (u.getRole() == Role.VENDOR) {
            vendor = vendorProfiles.findByUserId(u.getId())
                    .map(v -> new VendorPart(v.getBusinessName(), v.getSlug(), v.getCity(), v.getVerificationStatus(),
                            v.getPrimaryCategory().getCode()))
                    .orElse(null);
        }
        return new UserProfileDto(u.getId(), u.getEmail(), u.getFullName(), u.getPhone(), u.getRole(),
                u.getPreferredLanguage(), u.isDemo(), customer, vendor, u.isEmailNotifications(),
                email.mode() == EmailProperties.Mode.SMTP);
    }
}
