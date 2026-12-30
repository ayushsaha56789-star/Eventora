package com.eventora.auth;

import com.eventora.auth.AuthDtos.AuthResponse;
import com.eventora.auth.AuthDtos.LoginRequest;
import com.eventora.auth.AuthDtos.RegisterRequest;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.common.web.FixedWindowLimiter;
import com.eventora.config.AddressLimitProperties;
import com.eventora.user.UserDtos.UserSummaryDto;
import com.eventora.user.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Clock;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Sign-up, sign-in, staying signed in and signing out. Sign-up and sign-in answer with a short
 * access token (15 minutes, {@code EVENTORA_JWT_EXPIRY}) and set the refresh cookie
 * ({@link RefreshCookies}); {@code /refresh} trades the cookie for a new pair.
 *
 * <p>Sign-ups and sign-ins are also counted per client address, whatever the email
 * ({@link AddressLimitProperties}): over the limit they get 429 {@code TOO_MANY_REQUESTS}.
 */
@RestController
@RequestMapping("/api/auth")
@Tag(name = "Auth", description = "Register, log in and read the current user")
public class AuthController {

    private final AuthService authService;
    private final UserService userService;
    private final RefreshCookies cookies;
    private final FixedWindowLimiter signUps;
    private final FixedWindowLimiter signIns;

    public AuthController(AuthService authService, UserService userService, RefreshCookies cookies,
                          AddressLimitProperties limits, Clock clock) {
        this.authService = authService;
        this.userService = userService;
        this.cookies = cookies;
        this.signUps = new FixedWindowLimiter(limits.maxSignUps(), limits.window(), clock);
        this.signIns = new FixedWindowLimiter(limits.maxSignIns(), limits.window(), clock);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Register a customer or vendor account and receive a token",
            description = "Vendor accounts start with verification status PENDING and are hidden from search until an admin approves them. "
                    + "429 TOO_MANY_REQUESTS after 30 sign-ups from one network address within 15 minutes.")
    public ApiResponse<AuthResponse> register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http,
                                              HttpServletResponse response) {
        signUps.acquireOrThrow(http, response);
        AuthService.SignedIn signedIn = authService.register(request);
        cookies.write(response, signedIn.refreshToken());
        return ApiResponse.ok(signedIn.response(), "Account created.");
    }

    @PostMapping("/login")
    @Operation(summary = "Log in with email and password and receive a token",
            description = "After 5 failed attempts for the same email from the same address within 15 minutes, returns 429 TOO_MANY_ATTEMPTS; "
                    + "after 100 sign-ins of any email from one network address within 15 minutes, 429 TOO_MANY_REQUESTS. "
                    + "Also sets the HttpOnly refresh cookie: for 30 days with rememberMe, otherwise until the browser closes.")
    public ApiResponse<AuthResponse> login(@Valid @RequestBody LoginRequest request, HttpServletRequest http,
                                           HttpServletResponse response) {
        signIns.acquireOrThrow(http, response);
        AuthService.SignedIn signedIn = authService.login(request, FixedWindowLimiter.clientKey(http));
        cookies.write(response, signedIn.refreshToken());
        return ApiResponse.ok(signedIn.response());
    }

    @PostMapping("/refresh")
    @Operation(summary = "Trade the refresh cookie for a new access token and a new cookie",
            description = "Needs the X-Requested-With header (any value). Each refresh cookie works once. "
                    + "401 SESSION_ENDED (and the cookie is removed) when it has expired, was revoked or was used twice.")
    public ApiResponse<AuthResponse> refresh(@CookieValue(name = RefreshCookies.NAME, required = false) String token,
                                             @RequestHeader(name = RefreshCookies.APP_HEADER, required = false) String appHeader,
                                             HttpServletResponse response) {
        RefreshCookies.requireAppHeader(appHeader);
        AuthService.SignedIn signedIn;
        try {
            signedIn = authService.refresh(token);
        } catch (ApiException e) {
            cookies.clear(response);
            throw e;
        }
        cookies.write(response, signedIn.refreshToken());
        return ApiResponse.ok(signedIn.response());
    }

    @PostMapping("/logout")
    @Operation(summary = "Sign out on this device: ends the refresh cookie's sign-in and removes the cookie",
            description = "Needs the X-Requested-With header (any value). Works without a cookie too. "
                    + "An access token already issued stays valid until it expires (at most 15 minutes).")
    public ApiResponse<Void> logout(@CookieValue(name = RefreshCookies.NAME, required = false) String token,
                                    @RequestHeader(name = RefreshCookies.APP_HEADER, required = false) String appHeader,
                                    HttpServletResponse response) {
        RefreshCookies.requireAppHeader(appHeader);
        authService.logout(token);
        cookies.clear(response);
        return ApiResponse.ok(null, "Signed out.");
    }

    @GetMapping("/me")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "The account the token belongs to (re-read from the database)")
    public ApiResponse<UserSummaryDto> me(AuthUser user) {
        return ApiResponse.ok(UserSummaryDto.from(userService.requireActive(user.id())));
    }
}
