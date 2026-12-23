package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.user.UserStatus;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.ResultActions;

/** Staying signed in: the refresh cookie, its rotation, reuse detection and signing out. */
class RefreshTokenIntegrationTest extends IntegrationTest {

    private static final String PASSWORD = "Passw0rd!";

    @Autowired
    UserRepository users;

    @Autowired
    DataSource dataSource;

    JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
    }

    @Test
    void keepMeSignedInSetsA30DayHttpOnlyCookieAndAShortAccessToken() throws Exception {
        String email = newCustomer();
        MockHttpServletResponse response = login(email, true).andReturn().getResponse();

        String setCookie = refreshSetCookie(response);
        assertThat(setCookie)
                .startsWith("ev_refresh=")
                .contains("Path=/api/auth", "HttpOnly", "SameSite=Strict", "Secure", "Max-Age=2592000");
        assertThat(response.getContentAsString()).doesNotContain(cookieValue(setCookie));

        Instant expiresAt = Instant.parse(JsonPath.read(response.getContentAsString(), "$.data.expiresAt"));
        assertThat(Duration.between(Instant.now(), expiresAt)).isBetween(Duration.ofMinutes(14), Duration.ofMinutes(15));
    }

    @Test
    void withoutKeepMeSignedInTheCookieEndsWithTheBrowser() throws Exception {
        String email = newCustomer();
        String setCookie = refreshSetCookie(login(email, false).andReturn().getResponse());
        assertThat(setCookie).contains("HttpOnly", "SameSite=Strict").doesNotContain("Max-Age", "Expires");

        String registered = refreshSetCookie(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accountType":"CUSTOMER","fullName":"Test Customer","email":"%s","password":"%s","city":"Pune"}
                                """.formatted(uniqueEmail("reg"), PASSWORD)))
                .andExpect(status().isCreated())
                .andReturn().getResponse());
        assertThat(registered).startsWith("ev_refresh=").doesNotContain("Max-Age");
    }

    @Test
    void storesOnlyAHashOfTheToken() throws Exception {
        String email = newCustomer();
        String token = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));

        // Registering signed in too, so there are two sign-ins.
        List<String> hashes = jdbc.queryForList(
                "select token_hash from refresh_tokens t join users u on u.id = t.user_id where u.email = ?", String.class, email);
        assertThat(hashes).hasSize(2).allSatisfy(hash -> assertThat(hash).matches("[0-9a-f]{64}").doesNotContain(token));
    }

    @Test
    void refreshGivesANewAccessTokenAndANewCookie() throws Exception {
        String email = newCustomer();
        String first = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));

        MockHttpServletResponse refreshed = refresh(first)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.email").value(email))
                .andReturn().getResponse();
        String setCookie = refreshSetCookie(refreshed);
        assertThat(setCookie).contains("Max-Age=2592000");
        assertThat(cookieValue(setCookie)).isNotEqualTo(first);

        String accessToken = JsonPath.read(refreshed.getContentAsString(), "$.data.accessToken");
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(accessToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value(email));

        // A sign-in without "keep me signed in" stays a browser-session cookie after refreshing.
        String session = cookieValue(refreshSetCookie(login(email, false).andReturn().getResponse()));
        assertThat(refreshSetCookie(refresh(session).andExpect(status().isOk()).andReturn().getResponse()))
                .doesNotContain("Max-Age");
    }

    @Test
    void refreshNeedsTheAppHeader() throws Exception {
        String email = newCustomer();
        String token = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));

        mvc.perform(post("/api/auth/refresh").cookie(new Cookie(RefreshCookies.NAME, token)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(post("/api/auth/logout").cookie(new Cookie(RefreshCookies.NAME, token)))
                .andExpect(status().isForbidden());

        // Neither request did anything: the token still works.
        refresh(token).andExpect(status().isOk());
    }

    @Test
    void aMissingOrUnknownCookieEndsTheSessionAndRemovesTheCookie() throws Exception {
        MockHttpServletResponse missing = mvc.perform(post("/api/auth/refresh").header(RefreshCookies.APP_HEADER, "XMLHttpRequest"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("SESSION_ENDED"))
                .andReturn().getResponse();
        assertThat(refreshSetCookie(missing)).startsWith("ev_refresh=;").contains("Max-Age=0", "Path=/api/auth");

        for (String garbage : List.of("not-a-token", "A".repeat(43), "' or 1=1 --")) {
            refresh(garbage)
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.code").value("SESSION_ENDED"));
        }
    }

    @Test
    void twoTabsRefreshingAtOnceBothStaySignedIn() throws Exception {
        String email = newCustomer();
        String first = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));

        String tabA = cookieValue(refreshSetCookie(refresh(first).andExpect(status().isOk()).andReturn().getResponse()));
        // The second tab still sent the old cookie, a moment later: within the grace period.
        String tabB = cookieValue(refreshSetCookie(refresh(first).andExpect(status().isOk()).andReturn().getResponse()));

        assertThat(tabB).isNotEqualTo(tabA);
        refresh(tabA).andExpect(status().isOk());
        refresh(tabB).andExpect(status().isOk());
    }

    @Test
    void anOldTokenUsedAgainLaterEndsThatSignIn() throws Exception {
        String email = newCustomer();
        String stolen = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));
        String current = cookieValue(refreshSetCookie(refresh(stolen).andExpect(status().isOk()).andReturn().getResponse()));
        String otherDevice = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));

        // Pretend the replacement happened well before the grace period.
        jdbc.update("""
                update refresh_tokens set replaced_at = replaced_at - interval '5 minutes'
                where user_id = (select id from users where email = ?) and replaced_at is not null
                """, email);

        refresh(stolen)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("SESSION_ENDED"));
        // The whole sign-in ended, so the copy the real user holds stops working too...
        refresh(current).andExpect(status().isUnauthorized());
        // ...but a separate sign-in on another device is not affected.
        refresh(otherDevice).andExpect(status().isOk());
    }

    @Test
    void anExpiredTokenNoLongerWorks() throws Exception {
        String email = newCustomer();
        String token = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));
        jdbc.update("""
                update refresh_tokens set created_at = now() - interval '31 days', expires_at = now() - interval '1 minute'
                where user_id = (select id from users where email = ?)
                """, email);

        refresh(token).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error.code").value("SESSION_ENDED"));
    }

    @Test
    void signingOutEndsTheSignInAndRemovesTheCookie() throws Exception {
        String email = newCustomer();
        String first = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));
        String current = cookieValue(refreshSetCookie(refresh(first).andExpect(status().isOk()).andReturn().getResponse()));

        MockHttpServletResponse out = mvc.perform(post("/api/auth/logout")
                        .header(RefreshCookies.APP_HEADER, "XMLHttpRequest")
                        .cookie(new Cookie(RefreshCookies.NAME, current)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andReturn().getResponse();
        assertThat(refreshSetCookie(out)).contains("Max-Age=0");

        refresh(current).andExpect(status().isUnauthorized());
        // Even the grace period of the token it replaced is over: the sign-in is revoked.
        refresh(first).andExpect(status().isUnauthorized());

        // Signing out without a cookie (already signed out) is fine.
        mvc.perform(post("/api/auth/logout").header(RefreshCookies.APP_HEADER, "XMLHttpRequest"))
                .andExpect(status().isOk());
    }

    @Test
    void aSuspendedAccountCannotRefreshAndLosesEverySignIn() throws Exception {
        String email = newCustomer();
        String laptop = cookieValue(refreshSetCookie(login(email, true).andReturn().getResponse()));
        String phone = cookieValue(refreshSetCookie(login(email, false).andReturn().getResponse()));

        User user = users.findByEmail(email).orElseThrow();
        user.setStatus(UserStatus.SUSPENDED);
        users.save(user);

        refresh(laptop)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        Integer active = jdbc.queryForObject(
                "select count(*) from refresh_tokens where user_id = ? and revoked_at is null", Integer.class, user.getId());
        assertThat(active).isZero();

        // Lifting the suspension does not bring the old sign-ins back.
        user = users.findByEmail(email).orElseThrow();
        user.setStatus(UserStatus.ACTIVE);
        users.save(user);
        refresh(phone).andExpect(status().isUnauthorized());
    }

    private String newCustomer() throws Exception {
        String email = uniqueEmail("refresh");
        registerCustomer(email);
        return email;
    }

    private ResultActions login(String email, boolean remember) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\",\"rememberMe\":%s}".formatted(email, PASSWORD, remember)))
                .andExpect(status().isOk());
    }

    private ResultActions refresh(String token) throws Exception {
        return mvc.perform(post("/api/auth/refresh")
                .header(RefreshCookies.APP_HEADER, "XMLHttpRequest")
                .cookie(new Cookie(RefreshCookies.NAME, token)));
    }

    private static String refreshSetCookie(MockHttpServletResponse response) {
        List<String> cookies = response.getHeaders(HttpHeaders.SET_COOKIE).stream()
                .filter(c -> c.startsWith(RefreshCookies.NAME + "="))
                .toList();
        assertThat(cookies).as("one ev_refresh Set-Cookie header").hasSize(1);
        return cookies.getFirst();
    }

    private static String cookieValue(String setCookie) {
        return setCookie.substring(setCookie.indexOf('=') + 1, setCookie.indexOf(';'));
    }
}
