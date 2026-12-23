package com.eventora.auth;

import com.eventora.common.exception.ApiException;
import com.eventora.config.RefreshProperties;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * The refresh-token cookie: HttpOnly (page scripts can't read it), SameSite=Strict (other sites
 * can't make the browser send it), Secure in production, and sent only to {@code /api/auth}.
 * "Keep me signed in" gives it an expiry; otherwise it ends with the browser session.
 */
@Component
class RefreshCookies {

    static final String NAME = "ev_refresh";
    static final String PATH = "/api/auth";
    /**
     * Refresh and sign-out need this header. A page on another site can't add it without the
     * browser asking this API first (CORS), and the API doesn't allow other sites.
     */
    static final String APP_HEADER = "X-Requested-With";

    private final RefreshProperties properties;

    RefreshCookies(RefreshProperties properties) {
        this.properties = properties;
    }

    void write(HttpServletResponse response, RefreshTokenService.Issued token) {
        ResponseCookie.ResponseCookieBuilder cookie = base(token.value());
        if (token.remember()) {
            // The token was issued a moment ago for exactly this long.
            cookie.maxAge(properties.rememberFor());
        }
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.build().toString());
    }

    void clear(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, base("").maxAge(0).build().toString());
    }

    static void requireAppHeader(String value) {
        if (value == null || value.isBlank()) {
            throw ApiException.forbidden("FORBIDDEN", "This request must come from the Eventora app.");
        }
    }

    private ResponseCookie.ResponseCookieBuilder base(String value) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(properties.cookieSecure())
                .sameSite("Strict")
                .path(PATH);
    }
}
