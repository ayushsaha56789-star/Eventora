package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.config.JwtProperties;
import com.eventora.setting.PlatformSettings;
import com.eventora.support.IntegrationTest;
import com.eventora.user.CustomerProfileRepository;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.vendor.VendorOnboarding;
import com.jayway.jsonpath.JsonPath;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Every signed-in request reads the account again (AccountCheckFilter), so a suspension, a role
 * change, a deleted account or a new password applies at once, not when the access token expires.
 */
class AccountCheckIntegrationTest extends IntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private UserRepository users;
    @Autowired
    private JwtEncoder jwtEncoder;
    @Autowired
    private JwtProperties jwtProperties;

    // What AuthService needs, to run a password change on a fixed clock.
    @Autowired
    private CustomerProfileRepository customerProfiles;
    @Autowired
    private VendorCategoryRepository vendorCategories;
    @Autowired
    private VendorOnboarding vendorOnboarding;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private RefreshTokenService refreshTokens;
    @Autowired
    private LoginAttemptLimiter limiter;
    @Autowired
    private PlatformSettings settings;
    @Autowired
    private TransactionTemplate transactions;

    @Test
    void aSuspendedAccountIsRefusedAtOnceButCanStillReadPublicPages() throws Exception {
        String email = uniqueEmail("check-susp");
        String token = bearer(registerCustomer(email));
        me(token).andExpect(status().isOk());

        jdbc.update("update users set status = 'SUSPENDED' where email = ?", email);

        me(token).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"))
                .andExpect(jsonPath("$.path").value("/api/auth/me"));
        mvc.perform(get("/api/events").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        // Pages anyone can open still answer, as they would for a guest.
        mvc.perform(get("/api/home").header(HttpHeaders.AUTHORIZATION, token)).andExpect(status().isOk());
        mvc.perform(get("/api/vendors").header(HttpHeaders.AUTHORIZATION, token)).andExpect(status().isOk());

        jdbc.update("update users set status = 'ACTIVE' where email = ?", email);
        me(token).andExpect(status().isOk());
    }

    @Test
    void aTokenWithAnOldRoleIsRefused() throws Exception {
        String email = uniqueEmail("check-role");
        String token = bearer(registerCustomer(email));

        jdbc.update("update users set role = 'ADMIN' where email = ?", email);
        try {
            me(token).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
            // Even where no sign-in is needed: the app renews the token and then sees the new role.
            mvc.perform(get("/api/home").header(HttpHeaders.AUTHORIZATION, token))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
        } finally {
            jdbc.update("update users set role = 'CUSTOMER' where email = ?", email);
        }
        me(token).andExpect(status().isOk());
    }

    @Test
    void aTokenOfADeletedAccountIsRefused() throws Exception {
        String email = uniqueEmail("check-gone");
        String token = bearer(registerCustomer(email));

        jdbc.update("delete from users where email = ?", email);

        me(token).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
    }

    @Test
    void aNewPasswordEndsTheAccessTokensIssuedBeforeIt() throws Exception {
        String email = uniqueEmail("check-pw");
        registerCustomer(email);
        User user = users.findByEmail(email).orElseThrow();
        // A token from a few seconds ago, as another device would still hold.
        String earlier = bearer(tokenAt(user, Instant.now().minusSeconds(5)));
        me(earlier).andExpect(status().isOk());

        String body = mvc.perform(put("/api/users/me/password").header(HttpHeaders.AUTHORIZATION, earlier)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword":"Passw0rd!","newPassword":"Fresh-Start-42","rememberMe":false}"""))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String fresh = bearer(JsonPath.read(body, "$.data.accessToken"));

        me(earlier).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
        me(fresh).andExpect(status().isOk());
        Instant changedAt = users.findByEmail(email).orElseThrow().getPasswordChangedAt();
        assertThat(changedAt).isNotNull();
        assertThat(changedAt.getNano()).isZero();
    }

    /**
     * The change is made at .700 of a second. A token's iat is whole seconds, so the change is stored
     * rounded down too: the token the change hands back (iat at the same second) must still work.
     */
    @Test
    void theTokenAChangeHandsBackWorksWhenTheChangeIsPartWayThroughASecond() throws Exception {
        String email = uniqueEmail("check-pw-clock");
        String before = bearer(registerCustomer(email));
        Long id = users.findByEmail(email).orElseThrow().getId();
        // A couple of seconds ahead, so it is after the sign-up's token whatever the time now.
        Instant at = Instant.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(2).plusMillis(700);
        Clock fixed = Clock.fixed(at, ZoneOffset.UTC);
        AuthService auth = new AuthService(users, customerProfiles, vendorCategories, vendorOnboarding,
                passwordEncoder, new TokenService(jwtEncoder, jwtProperties, fixed), refreshTokens, limiter, fixed,
                settings);

        AuthService.SignedIn changed = transactions.execute(status ->
                auth.changePassword(id, new ChangePasswordRequest("Passw0rd!", "Fresh-Start-42", false)));

        assertThat(users.findById(id).orElseThrow().getPasswordChangedAt())
                .isEqualTo(at.truncatedTo(ChronoUnit.SECONDS));
        me(bearer(changed.response().accessToken())).andExpect(status().isOk());
        me(before).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
        // A token from the second before the change is refused too.
        me(bearer(tokenAt(users.findById(id).orElseThrow(), at.minusSeconds(1).plusMillis(250))))
                .andExpect(status().isUnauthorized());
    }

    private String tokenAt(User user, Instant issuedAt) {
        return new TokenService(jwtEncoder, jwtProperties, Clock.fixed(issuedAt, ZoneOffset.UTC)).issue(user).value();
    }

    private ResultActions me(String auth) throws Exception {
        return mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, auth));
    }
}
