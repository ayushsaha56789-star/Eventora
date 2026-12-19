package com.eventora.auth;

import com.eventora.auth.AuthDtos.AccountType;
import com.eventora.auth.AuthDtos.AuthResponse;
import com.eventora.auth.AuthDtos.LoginRequest;
import com.eventora.auth.AuthDtos.RegisterRequest;
import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.common.exception.ApiException;
import com.eventora.user.CustomerProfile;
import com.eventora.user.CustomerProfileRepository;
import com.eventora.user.Role;
import com.eventora.user.User;
import com.eventora.user.UserDtos.UserSummaryDto;
import com.eventora.user.UserRepository;
import com.eventora.vendor.VendorOnboarding;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Registration and login. Passwords are hashed with BCrypt; the plain password is never stored
 * or logged. Login failures give the same answer for an unknown email and a wrong password.
 */
@Service
public class AuthService {

    private final UserRepository users;
    private final CustomerProfileRepository customerProfiles;
    private final VendorCategoryRepository vendorCategories;
    private final VendorOnboarding vendorOnboarding;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final LoginAttemptLimiter limiter;
    private final Clock clock;
    /** Compared against when the email is unknown, so both failure paths take about the same time. */
    private final String dummyHash;

    public AuthService(UserRepository users, CustomerProfileRepository customerProfiles,
                       VendorCategoryRepository vendorCategories, VendorOnboarding vendorOnboarding,
                       PasswordEncoder passwordEncoder, TokenService tokenService, LoginAttemptLimiter limiter,
                       Clock clock) {
        this.users = users;
        this.customerProfiles = customerProfiles;
        this.vendorCategories = vendorCategories;
        this.vendorOnboarding = vendorOnboarding;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.limiter = limiter;
        this.clock = clock;
        this.dummyHash = passwordEncoder.encode("not-a-real-password-0");
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String email = normaliseEmail(request.email());
        boolean vendor = request.accountType() == AccountType.VENDOR;
        String city = trimToNull(request.city());
        String businessName = trimToNull(request.businessName());

        Map<String, String> errors = new LinkedHashMap<>();
        VendorCategory category = null;
        if (vendor) {
            if (businessName == null) {
                errors.put("businessName", "Enter your business name.");
            }
            if (city == null) {
                errors.put("city", "Enter the city you are based in.");
            }
            String code = trimToNull(request.vendorCategory());
            if (code == null) {
                errors.put("vendorCategory", "Choose your main service category.");
            } else {
                category = vendorCategories.findByCodeAndActiveTrue(code.toLowerCase(Locale.ROOT)).orElse(null);
                if (category == null) {
                    errors.put("vendorCategory", "Choose a valid service category.");
                }
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        if (users.existsByEmail(email)) {
            throw emailTaken();
        }

        User user = new User(email, passwordEncoder.encode(request.password()), request.fullName().trim(),
                vendor ? Role.VENDOR : Role.CUSTOMER);
        user.setPhone(trimToNull(request.phone()));
        if (request.preferredLanguage() != null) {
            user.setPreferredLanguage(request.preferredLanguage());
        }
        user.setLastLoginAt(clock.instant());
        try {
            users.saveAndFlush(user);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            // Another request registered the same email between the check and the insert.
            throw emailTaken();
        }
        if (vendor) {
            vendorOnboarding.createProfile(user, businessName, city, category);
        } else {
            customerProfiles.save(new CustomerProfile(user, city));
        }
        return respond(user);
    }

    @Transactional
    public AuthResponse login(LoginRequest request, String clientAddress) {
        String email = normaliseEmail(request.email());
        String limiterKey = clientAddress + "|" + email;
        limiter.checkAllowed(limiterKey);

        User user = users.findByEmail(email).orElse(null);
        boolean passwordOk = passwordEncoder.matches(request.password(), user == null ? dummyHash : user.getPasswordHash());
        if (user == null || !passwordOk) {
            limiter.recordFailure(limiterKey);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Email or password is incorrect.");
        }
        limiter.reset(limiterKey);
        if (user.isSuspended()) {
            throw ApiException.forbidden("ACCOUNT_SUSPENDED", "This account is suspended. Contact support.");
        }
        user.setLastLoginAt(clock.instant());
        return respond(user);
    }

    private AuthResponse respond(User user) {
        TokenService.IssuedToken token = tokenService.issue(user);
        return new AuthResponse(token.value(), "Bearer", token.expiresAt(), UserSummaryDto.from(user));
    }

    private static ApiException emailTaken() {
        return new ApiException(HttpStatus.CONFLICT, "EMAIL_TAKEN", "An account with this email already exists.",
                Map.of("email", "An account with this email already exists."));
    }

    static String normaliseEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
