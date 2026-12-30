package com.eventora.auth;

import com.eventora.user.UserRepository;
import com.eventora.user.UserRepository.AccountState;
import com.eventora.user.UserStatus;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Checks the account behind an access token on every request that carries one, once Spring
 * Security has validated the token (it runs right after the bearer token filter, see
 * config/SecurityConfig). A token says who signed in, and with which role, when it was issued.
 * This filter lets the account as it is now decide, so a suspension, a role change or a password
 * change applies to the next request, not when the token expires (up to 15 minutes later).
 * <ul>
 *   <li>The account no longer exists, its role is not the token's, or its password changed after
 *       the token was issued: 401 {@code TOKEN_INVALID}. The app then renews the token with its
 *       refresh cookie (each of these ends the account's other sign-ins) or signs out.</li>
 *   <li>The account is suspended: the request goes on as a guest's. Public pages still answer, and
 *       anything that needs a sign-in gets 403 {@code ACCOUNT_SUSPENDED} (see
 *       {@link #isSuspendedAccount}).</li>
 * </ul>
 * It reads three columns by primary key ({@link UserRepository#findAccountState}), not the whole
 * account. It is not a bean, so the servlet container doesn't also run it outside the security
 * chain.
 */
public final class AccountCheckFilter extends OncePerRequestFilter {

    private static final String SUSPENDED = AccountCheckFilter.class.getName() + ".SUSPENDED";

    private final UserRepository users;
    private final AuthenticationEntryPoint entryPoint;
    private final SecurityContextHolderStrategy contexts = SecurityContextHolder.getContextHolderStrategy();

    public AccountCheckFilter(UserRepository users, AuthenticationEntryPoint entryPoint) {
        this.users = users;
        this.entryPoint = entryPoint;
    }

    /** True when the request's token belongs to a suspended account (it then went on as a guest's). */
    public static boolean isSuspendedAccount(HttpServletRequest request) {
        return Boolean.TRUE.equals(request.getAttribute(SUSPENDED));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (contexts.getContext().getAuthentication() instanceof JwtAuthenticationToken authentication) {
            Jwt jwt = authentication.getToken();
            Optional<AccountState> account = users.findAccountState(Long.valueOf(jwt.getSubject()));
            if (account.isEmpty() || !account.get().getRole().name().equals(jwt.getClaimAsString("role"))
                    || issuedBeforePasswordChange(jwt.getIssuedAt(), account.get().getPasswordChangedAt())) {
                contexts.clearContext();
                entryPoint.commence(request, response, new InvalidBearerTokenException(
                        "The account changed after this token was issued."));
                return;
            }
            if (account.get().getStatus() == UserStatus.SUSPENDED) {
                contexts.clearContext();
                request.setAttribute(SUSPENDED, Boolean.TRUE);
            }
        }
        chain.doFilter(request, response);
    }

    /**
     * The time to store for a password change made {@code now}: rounded down to the second, as a
     * token's {@code iat} is (the database checks it is whole seconds).
     */
    static Instant passwordChangeTime(Instant now) {
        return now.truncatedTo(ChronoUnit.SECONDS);
    }

    /**
     * Both times are whole seconds ({@link #passwordChangeTime}), so the token the change hands
     * out is not before it, and only a token issued earlier in that same second is let through.
     */
    static boolean issuedBeforePasswordChange(Instant issuedAt, Instant passwordChangedAt) {
        if (passwordChangedAt == null) {
            return false;
        }
        return issuedAt == null || issuedAt.isBefore(passwordChangedAt);
    }
}
