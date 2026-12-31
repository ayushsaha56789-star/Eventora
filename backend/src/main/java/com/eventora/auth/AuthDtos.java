package com.eventora.auth;

import com.eventora.common.validation.MaxUtf8Bytes;
import com.eventora.common.validation.PlainText;
import com.eventora.user.UserDtos.UserSummaryDto;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/** Request and response bodies for /api/auth. */
public final class AuthDtos {

    private AuthDtos() {}

    /** bcrypt reads at most 72 bytes; Hindi letters take 3 bytes each and emoji 4. */
    static final String PASSWORD_TOO_LONG = "Use a shorter password: at most 72 characters, or fewer with Hindi letters or emoji.";

    /** Self-registration is limited to these roles. Admin accounts cannot be self-registered. */
    public enum AccountType {
        CUSTOMER,
        VENDOR
    }

    /**
     * {@code businessName} and {@code vendorCategory} are required for vendors; {@code city} is
     * required for vendors and optional for customers. Those rules are checked in AuthService.
     * {@code rememberMe} works as on {@link LoginRequest}.
     */
    public record RegisterRequest(
            @NotNull(message = "Choose customer or vendor.") AccountType accountType,
            @NotBlank(message = "Enter your name.") @Size(max = 120, message = "Use at most 120 characters.")
            @Pattern(regexp = ".*\\S.*", message = "Enter your name on one line.") @PlainText(lines = false)
            String fullName,
            @NotBlank(message = "Enter your email.") @Email(message = "Enter a valid email address.")
            @Size(max = 254, message = "Use at most 254 characters.") @PlainText(lines = false) String email,
            @NotBlank(message = "Enter a password.")
            @Size(min = 8, max = 72, message = "Use 8 to 72 characters.")
            @MaxUtf8Bytes(value = 72, message = PASSWORD_TOO_LONG)
            @Pattern(regexp = "^(?=.*[A-Za-z])(?=.*\\d).+$", message = "Use at least one letter and one number.")
            String password,
            @Pattern(regexp = "^[+0-9 ()-]{7,20}$", message = "Enter a valid phone number.") String phone,
            @Size(max = 80, message = "Use at most 80 characters.") @PlainText(lines = false) String city,
            @Pattern(regexp = "^(en|hi)$", message = "Language must be en or hi.") String preferredLanguage,
            @Size(max = 120, message = "Use at most 120 characters.") @PlainText(lines = false) String businessName,
            @Size(max = 40) String vendorCategory,
            Boolean rememberMe) {}

    /**
     * {@code rememberMe} is "Keep me signed in": true keeps the sign-in for 30 days after the app was
     * last used; false or missing ends it with the browser session.
     */
    public record LoginRequest(
            @NotBlank(message = "Enter your email.") @Size(max = 254) String email,
            @NotBlank(message = "Enter your password.") @Size(max = 72)
            @MaxUtf8Bytes(value = 72, message = PASSWORD_TOO_LONG) String password,
            Boolean rememberMe) {}

    /**
     * The access token is short (15 minutes by default). The refresh token is never in the body: it
     * comes as the HttpOnly {@code ev_refresh} cookie, used by {@code POST /api/auth/refresh}.
     */
    public record AuthResponse(String accessToken, String tokenType, Instant expiresAt, UserSummaryDto user) {}
}
