package com.eventora.auth;

import com.eventora.auth.AuthDtos.AuthResponse;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Changing the password. It is under {@code /api/users/me} with the rest of the account, but lives
 * in this package because it ends every sign-in and starts a new one for this device, with the
 * refresh cookie that only this package writes ({@link RefreshCookies}).
 */
@RestController
@RequestMapping("/api/users/me")
@RequiredArgsConstructor
@Tag(name = "Account")
@SecurityRequirement(name = "bearer")
public class PasswordController {

    private final AuthService authService;
    private final RefreshCookies cookies;

    @PutMapping("/password")
    @Operation(summary = "Change my password",
            description = "Needs the current password. Ends every sign-in of the account, on every device, and answers "
                    + "like sign-in: a new access token and a new refresh cookie for this device. Access tokens handed out "
                    + "before keep working until they expire (15 minutes). 400 WRONG_PASSWORD (field currentPassword), "
                    + "429 TOO_MANY_ATTEMPTS after repeated wrong passwords, 403 DEMO_ACCOUNT for the demo accounts.")
    public ApiResponse<AuthResponse> change(AuthUser user, @Valid @RequestBody ChangePasswordRequest request,
                                            HttpServletResponse response) {
        AuthService.SignedIn signedIn = authService.changePassword(user.id(), request);
        cookies.write(response, signedIn.refreshToken());
        return ApiResponse.ok(signedIn.response(), "Password changed. You were signed out on your other devices.");
    }
}
