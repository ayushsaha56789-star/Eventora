package com.eventora.auth;

import com.eventora.common.validation.MaxUtf8Bytes;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Body of {@code PUT /api/users/me/password}. The current password is needed; the new one follows
 * the sign-up rules, so a password that can be set is always one that can sign in. {@code
 * rememberMe} is how long this device's new sign-in lasts, as on sign-in: the app sends the choice
 * made when it signed in.
 */
public record ChangePasswordRequest(
        @NotBlank(message = "Enter your current password.") @Size(max = 72)
        @MaxUtf8Bytes(value = 72, message = AuthDtos.PASSWORD_TOO_LONG) String currentPassword,
        @NotBlank(message = "Enter a new password.")
        @Size(min = 8, max = 72, message = "Use 8 to 72 characters.")
        @MaxUtf8Bytes(value = 72, message = AuthDtos.PASSWORD_TOO_LONG)
        @Pattern(regexp = "^(?=.*[A-Za-z])(?=.*\\d).+$", message = "Use at least one letter and one number.")
        String newPassword,
        Boolean rememberMe) {}
