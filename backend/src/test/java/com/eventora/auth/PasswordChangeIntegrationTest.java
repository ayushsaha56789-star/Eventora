package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.support.IntegrationTest;
import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.ResultActions;

/** Changing the password: the current one is needed, other sign-ins end, this device stays signed in. */
class PasswordChangeIntegrationTest extends IntegrationTest {

    private static final String OLD = "Passw0rd!";
    private static final String NEW = "Fresh-Start-42";

    @Test
    void changingThePasswordEndsEverySignInAndStartsANewOneForThisDevice() throws Exception {
        String email = uniqueEmail("pw");
        String token = registerCustomer(email);
        String otherDevice = cookieValue(refreshSetCookie(signIn(email, OLD, true)
                .andExpect(status().isOk()).andReturn().getResponse()));

        MockHttpServletResponse changed = change(token, OLD, NEW, true)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accessToken", notNullValue()))
                .andExpect(jsonPath("$.data.user.email").value(email))
                .andReturn().getResponse();
        String setCookie = refreshSetCookie(changed);
        assertThat(setCookie).contains("Path=/api/auth", "HttpOnly", "SameSite=Strict", "Max-Age=2592000");
        assertThat(changed.getContentAsString()).doesNotContain(OLD, NEW, cookieValue(setCookie));

        refresh(otherDevice).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("SESSION_ENDED"));
        refresh(cookieValue(setCookie)).andExpect(status().isOk());

        signIn(email, OLD, false).andExpect(status().isUnauthorized());
        signIn(email, NEW, false).andExpect(status().isOk());
    }

    @Test
    void withoutKeepMeSignedInTheNewSignInEndsWithTheBrowser() throws Exception {
        String token = registerCustomer(uniqueEmail("pw-session"));

        String setCookie = refreshSetCookie(change(token, OLD, NEW, false)
                .andExpect(status().isOk()).andReturn().getResponse());

        assertThat(setCookie).startsWith("ev_refresh=").doesNotContain("Max-Age", "Expires");
    }

    @Test
    void aWrongCurrentPasswordIsAFieldErrorAndRepeatedOnesAreLimited() throws Exception {
        String email = uniqueEmail("pw-wrong");
        String token = registerCustomer(email);

        for (int i = 0; i < 5; i++) {
            change(token, "Wrong-123", NEW, false)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("WRONG_PASSWORD"))
                    .andExpect(jsonPath("$.error.fields.currentPassword").value("This is not your current password."));
        }
        change(token, OLD, NEW, false)
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_ATTEMPTS"));

        // Only changing the password is held back: signing in still works, with the old password.
        signIn(email, OLD, false).andExpect(status().isOk());
    }

    @Test
    void theNewPasswordFollowsTheSignUpRulesAndMustBeNew() throws Exception {
        String email = uniqueEmail("pw-rules");
        String token = registerCustomer(email);

        change(token, OLD, "short1", false).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.newPassword").value("Use 8 to 72 characters."));
        change(token, OLD, "onlyletters", false).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.newPassword").value("Use at least one letter and one number."));
        // 27 characters, but 77 bytes: bcrypt would refuse it, so it is a field error, not a 500.
        String longHindi = "क".repeat(25) + "a1";
        change(token, OLD, longHindi, false).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.newPassword").value(AuthDtos.PASSWORD_TOO_LONG));
        change(token, longHindi, NEW, false).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.currentPassword").value(AuthDtos.PASSWORD_TOO_LONG));
        change(token, OLD, OLD, false).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.newPassword").value("Choose a password different from your current one."));
        change(token, "", NEW, false).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.currentPassword").value("Enter your current password."));

        signIn(email, OLD, false).andExpect(status().isOk());
    }

    @Test
    void theDemoAccountsKeepTheirPublishedPassword() throws Exception {
        String token = loginDemo(DemoDataSeeder.CUSTOMER_EMAIL);

        change(token, DemoDataSeeder.DEMO_PASSWORD, NEW, false)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("DEMO_ACCOUNT"));

        signIn(DemoDataSeeder.CUSTOMER_EMAIL, DemoDataSeeder.DEMO_PASSWORD, false).andExpect(status().isOk());
    }

    @Test
    void needsASignedInUser() throws Exception {
        mvc.perform(put("/api/users/me/password").contentType(MediaType.APPLICATION_JSON)
                        .content(body(OLD, NEW, false)))
                .andExpect(status().isUnauthorized());
    }

    private ResultActions change(String token, String current, String next, boolean remember) throws Exception {
        return mvc.perform(put("/api/users/me/password")
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(current, next, remember)));
    }

    private static String body(String current, String next, boolean remember) {
        return """
                {"currentPassword":"%s","newPassword":"%s","rememberMe":%s}
                """.formatted(current, next, remember);
    }

    private ResultActions signIn(String email, String password, boolean remember) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("""
                {"email":"%s","password":"%s","rememberMe":%s}
                """.formatted(email, password, remember)));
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
