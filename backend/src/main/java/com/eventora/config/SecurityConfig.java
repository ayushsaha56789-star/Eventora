package com.eventora.config;

import com.eventora.auth.AccountCheckFilter;
import com.eventora.common.api.ApiErrorResponse;
import com.eventora.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import tools.jackson.databind.json.JsonMapper;

/**
 * Stateless JWT security. Public (GET only): catalog, home feed, vendor search, vendor profiles,
 * busy days, reviews and photos, package comparison; plus login, registration, API docs and health.
 * <ul>
 *   <li>ADMIN: {@code /api/admin/**}</li>
 *   <li>VENDOR: {@code /api/vendors/me/**}, {@code /api/payments/**} (confirming, rejecting and
 *       refunding payment records), {@code /api/services/**}, changing packages and replying to a
 *       review</li>
 *   <li>CUSTOMER: {@code /api/favourites/**}, {@code /api/events/**}, sending a booking request,
 *       answering a quotation ({@code /api/quotations/**}) and writing a review</li>
 *   <li>CUSTOMER or VENDOR: the rest of {@code /api/bookings/**}. The services then check that the
 *       caller is the booking's customer or vendor and that the action belongs to that side. Also
 *       {@code /api/complaints/**} and reporting a review.</li>
 * </ul>
 * Everything else needs a valid token. Every request with a valid token then reads the account
 * again ({@link AccountCheckFilter}): a suspended account is answered as a guest, and gets 403
 * {@code ACCOUNT_SUSPENDED} where a sign-in is needed; a token from before a role or password
 * change is 401 {@code TOKEN_INVALID}. Spring's CSRF protection is off because the API reads bearer
 * tokens, not cookies. The one cookie, the refresh token, is SameSite=Strict, is sent only to
 * {@code /api/auth}, and its two endpoints also need a header that other sites can't add
 * (see auth/RefreshCookies).
 */
@Configuration(proxyBeanMethods = false)
class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JsonMapper jsonMapper, UserRepository users)
            throws Exception {
        AuthenticationEntryPoint entryPoint = (request, response, ex) -> {
            if (AccountCheckFilter.isSuspendedAccount(request)) {
                write(jsonMapper, request, response, HttpStatus.FORBIDDEN, "ACCOUNT_SUSPENDED",
                        "This account is suspended. Contact support.");
                return;
            }
            boolean badToken = ex instanceof InvalidBearerTokenException;
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, badToken ? "Bearer error=\"invalid_token\"" : "Bearer");
            write(jsonMapper, request, response, HttpStatus.UNAUTHORIZED,
                    badToken ? "TOKEN_INVALID" : "UNAUTHENTICATED",
                    badToken ? "Your session has expired or is invalid. Please log in again." : "Please log in to continue.");
        };
        AccessDeniedHandler deniedHandler = (request, response, ex) -> write(jsonMapper, request, response,
                HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to do this.");

        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login",
                                "/api/auth/refresh", "/api/auth/logout").permitAll()
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/vendors/me", "/api/vendors/me/**").hasRole("VENDOR")
                        // Vendor studio (Phase 5): photos and reviews are public; the rest is the vendor's.
                        .requestMatchers(HttpMethod.GET, "/api/vendors/*/reviews", "/api/media/*").permitAll()
                        .requestMatchers("/api/services", "/api/services/**").hasRole("VENDOR")
                        .requestMatchers(HttpMethod.POST, "/api/packages").hasRole("VENDOR")
                        .requestMatchers(HttpMethod.PUT, "/api/packages/*").hasRole("VENDOR")
                        .requestMatchers(HttpMethod.DELETE, "/api/packages/*").hasRole("VENDOR")
                        .requestMatchers(HttpMethod.POST, "/api/reviews").hasRole("CUSTOMER")
                        .requestMatchers(HttpMethod.PUT, "/api/reviews/*/reply").hasRole("VENDOR")
                        .requestMatchers(HttpMethod.POST, "/api/reviews/*/flag").hasAnyRole("CUSTOMER", "VENDOR")
                        .requestMatchers("/api/favourites", "/api/favourites/**").hasRole("CUSTOMER")
                        // An invitation to plan an event can be seen and declined without an account
                        // (rate-limited); accepting it needs a customer account (the rule below).
                        .requestMatchers(HttpMethod.GET, "/api/events/invites/*").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/events/invites/*/decline").permitAll()
                        .requestMatchers("/api/events", "/api/events/**").hasRole("CUSTOMER")
                        .requestMatchers(HttpMethod.GET, "/api/ai/status").authenticated()
                        .requestMatchers("/api/ai/**").hasRole("CUSTOMER")
                        .requestMatchers(HttpMethod.POST, "/api/bookings").hasRole("CUSTOMER")
                        .requestMatchers("/api/bookings", "/api/bookings/**").hasAnyRole("CUSTOMER", "VENDOR")
                        .requestMatchers("/api/quotations/**").hasRole("CUSTOMER")
                        .requestMatchers("/api/payments/**").hasRole("VENDOR")
                        .requestMatchers("/api/complaints", "/api/complaints/**").hasAnyRole("CUSTOMER", "VENDOR")
                        .requestMatchers(HttpMethod.GET, "/api/categories/**", "/api/home", "/api/vendors", "/api/vendors/*",
                                "/api/vendors/*/availability", "/api/packages/compare").permitAll()
                        // Guests reply through their private link without an account (rate-limited).
                        .requestMatchers(HttpMethod.GET, "/api/rsvp/*", "/api/rsvp/*/calendar.ics").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/rsvp/*").permitAll()
                        .requestMatchers("/v3/api-docs", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**").permitAll()
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/error").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(rs -> rs
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter()))
                        .authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler(deniedHandler))
                .addFilterAfter(new AccountCheckFilter(users, entryPoint), BearerTokenAuthenticationFilter.class)
                .exceptionHandling(e -> e.authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler));
        return http.build();
    }

    /** Maps the {@code role} claim to a single {@code ROLE_<role>} authority. */
    private static JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtGrantedAuthoritiesConverter authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName("role");
        authorities.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(authorities);
        return converter;
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(CorsProperties properties) {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(properties.allowedOrigins());
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE, HttpHeaders.ACCEPT_LANGUAGE, "X-Request-Id"));
        config.setExposedHeaders(List.of("X-Request-Id"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    /** Stores new passwords as {@code {bcrypt}...} and can still verify older formats if the default changes. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    private static void write(JsonMapper jsonMapper, HttpServletRequest request, HttpServletResponse response,
                              HttpStatus status, String code, String message) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        jsonMapper.writeValue(response.getOutputStream(), ApiErrorResponse.of(code, message, Map.of(), request.getRequestURI()));
    }
}
