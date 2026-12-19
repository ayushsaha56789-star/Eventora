package com.eventora.auth;

import com.eventora.auth.AuthDtos.AuthResponse;
import com.eventora.auth.AuthDtos.LoginRequest;
import com.eventora.auth.AuthDtos.RegisterRequest;
import com.eventora.common.api.ApiResponse;
import com.eventora.user.UserDtos.UserSummaryDto;
import com.eventora.user.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Sign-up and sign-in. Logout is client-side (the app discards the token); tokens expire after
 * {@code EVENTORA_JWT_EXPIRY}.
 */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(name = "Auth", description = "Register, log in and read the current user")
public class AuthController {

    private final AuthService authService;
    private final UserService userService;

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Register a customer or vendor account and receive a token",
            description = "Vendor accounts start with verification status PENDING and are hidden from search until an admin approves them.")
    public ApiResponse<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ApiResponse.ok(authService.register(request), "Account created.");
    }

    @PostMapping("/login")
    @Operation(summary = "Log in with email and password and receive a token",
            description = "After 5 failed attempts for the same email from the same address within 15 minutes, returns 429.")
    public ApiResponse<AuthResponse> login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        return ApiResponse.ok(authService.login(request, http.getRemoteAddr()));
    }

    @GetMapping("/me")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "The account the token belongs to (re-read from the database)")
    public ApiResponse<UserSummaryDto> me(AuthUser user) {
        return ApiResponse.ok(UserSummaryDto.from(userService.requireActive(user.id())));
    }
}
