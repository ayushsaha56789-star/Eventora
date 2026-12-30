package com.eventora.auth;

import com.eventora.auth.AuthDtos.AccountType;
import com.eventora.auth.AuthDtos.AuthResponse;
import com.eventora.auth.AuthDtos.LoginRequest;
import com.eventora.auth.AuthDtos.RegisterRequest;
import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.common.exception.ApiException;
import com.eventora.setting.PlatformSettings;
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
 * Registration, login, staying signed in and signing out. Passwords are hashed with BCrypt; the
 * plain password is never stored or logged. Login failures give the same answer for an unknown
 * email and a wrong password.
 *
 * <p>Signing in gives a short access token (the response body) and a refresh token (a cookie, set
 * by AuthController). {@link #refresh} trades the refresh token for a new pair and re-reads the
 * user. A changed role, a suspension or a new password applies to the next request anyway: every
 * signed-in request reads the account again (AccountCheckFilter).
 */
@Service
public class AuthService {

    private final UserRepository users;
    private final CustomerProfileRepository customerProfiles;
    private final VendorCategoryRepository vendorCategories;
    private final VendorOnboarding vendorOnboarding;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final RefreshTokenService refreshTokens;
    private final LoginAttemptLimiter limiter;
    private final Clock clock;
    private final PlatformSettings settings;
    /** Compared against when the email is unknown, so both failure paths take about the same time. */
    private final String dummyHash;

    public AuthService(UserRepository users, CustomerProfileRepository customerProfiles,
                       VendorCategoryRepository vendorCategories, VendorOnboarding vendorOnboarding,
                       PasswordEncoder passwordEncoder, TokenService tokenService, RefreshTokenService refreshTokens,
                       LoginAttemptLimiter limiter, Clock clock,
                       PlatformSettings settings) {
        this.users = users;
        this.customerProfiles = customerProfiles;
        this.vendorCategories = vendorCategories;
        this.vendorOnboarding = vendorOnboarding;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.refreshTokens = refreshTokens;
        this.limiter = limiter;
        this.clock = clock;
        this.settings = settings;
        this.dummyHash = passwordEncoder.encode("not-a-real-password-0");
    }

    /** A sign-in: the response body, and the refresh token AuthController puts in the cookie. */
    public record SignedIn(AuthResponse response, RefreshTokenService.Issued refreshToken) {}

    @Transactional
    public SignedIn register(RegisterRequest request) {
        String email = normaliseEmail(request.email());
        boolean vendor = request.accountType() == AccountType.VENDOR;
        String city = trimToNull(request.city());
        String businessName = trimToNull(request.businessName());
        // Admins can pause sign-ups for either account type (platform settings).
        if (vendor ? !settings.vendorsCanRegister() : !settings.customersCanRegister()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "REGISTRATION_CLOSED",
                    "New " + (vendor ? "vendor" : "customer") + " sign-ups are closed for now.");
        }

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
        return signIn(user, Boolean.TRUE.equals(request.rememberMe()));
    }

    @Transactional
    public SignedIn login(LoginRequest request, String clientAddress) {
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
            throw suspended();
        }
        user.setLastLoginAt(clock.instant());
        return signIn(user, Boolean.TRUE.equals(request.rememberMe()));
    }

    /**
     * Trades a refresh token for a new access token and refresh token. The user is read again, so
     * the new access token carries the current role. 401 {@code SESSION_ENDED} when the token can't
     * be used; 403 {@code ACCOUNT_SUSPENDED} (and every sign-in of that user ends) when the account
     * is suspended. Changes made before the error, such as ending a sign-in, are kept.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public SignedIn refresh(String presentedToken) {
        RefreshToken current = refreshTokens.claim(presentedToken);
        User user = users.findById(current.getUserId()).orElse(null);
        if (user == null) {
            refreshTokens.endFamily(current);
            throw RefreshTokenService.sessionEnded();
        }
        if (user.isSuspended()) {
            refreshTokens.revokeAll(user.getId());
            throw suspended();
        }
        return new SignedIn(respond(user), refreshTokens.replace(current));
    }

    /**
     * Changes the signed-in user's password. The current password is checked first, with the same
     * limit on failed attempts as sign-in, counted per account (the caller already has a token).
     * Every sign-in of the account then ends, on every device, and a new one starts for this
     * device. An access token handed out before keeps working until it expires (15 minutes).
     *
     * <p>400 {@code WRONG_PASSWORD} (field {@code currentPassword}) for a wrong current password,
     * never 401, which would sign the app out; 400 {@code VALIDATION_FAILED} (field
     * {@code newPassword}) when the new password is the current one; 403 {@code DEMO_ACCOUNT} for
     * the demo accounts, whose password is published in the README so anyone can try them.
     */
    @Transactional
    public SignedIn changePassword(Long userId, ChangePasswordRequest request) {
        String limiterKey = "password|" + userId;
        limiter.checkAllowed(limiterKey);
        User user = users.findById(userId).orElseThrow(RefreshTokenService::sessionEnded);
        if (user.isSuspended()) {
            throw suspended();
        }
        if (user.isDemo()) {
            throw ApiException.forbidden("DEMO_ACCOUNT",
                    "Demo accounts can't change their password, so everyone can keep signing in to try them.");
        }
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            limiter.recordFailure(limiterKey);
            throw new ApiException(HttpStatus.BAD_REQUEST, "WRONG_PASSWORD", "Your current password is not correct.",
                    Map.of("currentPassword", "This is not your current password."));
        }
        limiter.reset(limiterKey);
        if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
            throw ApiException.invalidFields(Map.of("newPassword", "Choose a password different from your current one."));
        }
        // Before revokeAll: its bulk update flushes this change and then clears the persistence context.
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        // Access tokens issued before this are refused from now on (AccountCheckFilter). Rounded down
        // to the second like a token's iat, and taken before the new token, so that token is not before it.
        user.setPasswordChangedAt(AccountCheckFilter.passwordChangeTime(clock.instant()));
        refreshTokens.revokeAll(user.getId());
        return signIn(user, Boolean.TRUE.equals(request.rememberMe()));
    }

    /** Ends the sign-in the refresh token belongs to (on this device; others stay signed in). */
    @Transactional
    public void logout(String presentedToken) {
        refreshTokens.revoke(presentedToken);
    }

    private SignedIn signIn(User user, boolean remember) {
        return new SignedIn(respond(user), refreshTokens.start(user.getId(), remember));
    }

    private AuthResponse respond(User user) {
        TokenService.IssuedToken token = tokenService.issue(user);
        return new AuthResponse(token.value(), "Bearer", token.expiresAt(), UserSummaryDto.from(user));
    }

    private static ApiException suspended() {
        return ApiException.forbidden("ACCOUNT_SUSPENDED", "This account is suspended. Contact support.");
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
