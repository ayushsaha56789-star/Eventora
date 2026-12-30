package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.support.IntegrationTest;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.user.UserStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

class AuthIntegrationTest extends IntegrationTest {

    @Autowired
    UserRepository users;

    @Test
    void registersCustomerWithHashedPasswordAndProfile() throws Exception {
        String email = uniqueEmail("cust");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"  Asha Rao ","email":"%s","password":"Passw0rd!",
                         "city":"Pune","preferredLanguage":"hi"}
                        """.formatted(email.toUpperCase())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.data.accessToken", notNullValue()))
                .andExpect(jsonPath("$.data.user.email").value(email))
                .andExpect(jsonPath("$.data.user.fullName").value("Asha Rao"))
                .andExpect(jsonPath("$.data.user.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.data.user.preferredLanguage").value("hi"))
                .andExpect(jsonPath("$.data.user.demo").value(false));

        User saved = users.findByEmail(email).orElseThrow();
        assertThat(saved.getPasswordHash()).startsWith("{bcrypt}").doesNotContain("Passw0rd!");

        String token = login(email, "Passw0rd!");
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.customer.city").value("Pune"))
                .andExpect(jsonPath("$.data.vendor").doesNotExist());
    }

    @Test
    void registersVendorAsPendingAndHiddenFromSearch() throws Exception {
        String email = uniqueEmail("vend");
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Ravi Shah","email":"%s","password":"Passw0rd!",
                         "city":"Surat","businessName":"Zestwave Caterers","vendorCategory":"CATERERS"}
                        """.formatted(email)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.user.role").value("VENDOR"))
                .andReturn().getResponse().getContentAsString();
        String token = com.jayway.jsonpath.JsonPath.read(body, "$.data.accessToken");

        mvc.perform(get("/api/vendors/me").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verificationStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.slug").value("zestwave-caterers-surat"))
                .andExpect(jsonPath("$.data.primaryCategory.code").value("caterers"))
                .andExpect(jsonPath("$.data.serviceAreas[0]").value("Surat"))
                .andExpect(jsonPath("$.data.startingPrice").doesNotExist());

        mvc.perform(get("/api/vendors").param("q", "Zestwave"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(0));
    }

    @Test
    void rejectsDuplicateEmailIgnoringCase() throws Exception {
        String email = uniqueEmail("dup");
        registerCustomer(email);
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Someone","email":"%s","password":"Passw0rd!"}
                        """.formatted(email.toUpperCase())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("EMAIL_TAKEN"))
                .andExpect(jsonPath("$.error.fields.email", notNullValue()));
    }

    @Test
    void cannotSelfRegisterAsAdmin() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"ADMIN","fullName":"Mallory","email":"%s","password":"Passw0rd!"}
                        """.formatted(uniqueEmail("adm"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("MALFORMED_REQUEST"));
    }

    @Test
    void validatesRegistrationFields() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"","email":"not-an-email","password":"short",
                         "phone":"abc","preferredLanguage":"fr"}
                        """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.fullName", notNullValue()))
                .andExpect(jsonPath("$.error.fields.email", notNullValue()))
                .andExpect(jsonPath("$.error.fields.password", notNullValue()))
                .andExpect(jsonPath("$.error.fields.phone", notNullValue()))
                .andExpect(jsonPath("$.error.fields.preferredLanguage", notNullValue()));

        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"No Digits","email":"%s","password":"onlyletters"}
                        """.formatted(uniqueEmail("weak"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.password").value("Use at least one letter and one number."));
    }

    @Test
    void vendorRegistrationNeedsBusinessDetails() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Vendor","email":"%s","password":"Passw0rd!"}
                        """.formatted(uniqueEmail("v1"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.businessName", notNullValue()))
                .andExpect(jsonPath("$.error.fields.city", notNullValue()))
                .andExpect(jsonPath("$.error.fields.vendorCategory", notNullValue()));

        String email = uniqueEmail("v2");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Vendor","email":"%s","password":"Passw0rd!",
                         "city":"Pune","businessName":"Acme","vendorCategory":"spaceships"}
                        """.formatted(email)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.vendorCategory").value("Choose a valid service category."));
        assertThat(users.existsByEmail(email)).isFalse();
    }

    @Test
    void logsInDemoAccountsWithRoles() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("""
                        {"email":" Admin@Eventora.test ","password":"%s"}
                        """.formatted(DemoDataSeeder.DEMO_PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.role").value("ADMIN"))
                .andExpect(jsonPath("$.data.user.demo").value(true))
                .andExpect(jsonPath("$.data.expiresAt", notNullValue()));

        String token = loginDemo(DemoDataSeeder.VENDOR_EMAIL);
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value(DemoDataSeeder.VENDOR_EMAIL))
                .andExpect(jsonPath("$.data.role").value("VENDOR"));
    }

    @Test
    void wrongPasswordAndUnknownEmailLookTheSame() throws Exception {
        String email = uniqueEmail("pw");
        registerCustomer(email);
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"Wrong123\"}".formatted(email)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("INVALID_CREDENTIALS"));
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"Wrong123\"}".formatted(uniqueEmail("nobody"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.error.message").value("Email or password is incorrect."));
    }

    @Test
    void locksOutAfterRepeatedFailures() throws Exception {
        String email = uniqueEmail("lock");
        registerCustomer(email);
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"%s\",\"password\":\"Wrong123\"}".formatted(email)))
                    .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"Passw0rd!\"}".formatted(email)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_ATTEMPTS"));
    }

    @Test
    void suspendedAccountCannotLogInOrUseOldToken() throws Exception {
        String email = uniqueEmail("susp");
        String token = registerCustomer(email);
        User user = users.findByEmail(email).orElseThrow();
        user.setStatus(UserStatus.SUSPENDED);
        users.save(user);

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"Passw0rd!\"}".formatted(email)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
    }

    @Test
    void protectedEndpointsNeedAValidToken() throws Exception {
        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"))
                .andExpect(jsonPath("$.path").value("/api/auth/me"));

        String token = registerCustomer(uniqueEmail("tamper"));
        String tampered = token.substring(0, token.length() - 3) + (token.endsWith("abc") ? "xyz" : "abc");
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(tampered)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, "Bearer not.a.jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
    }

    @Test
    void echoesRequestId() throws Exception {
        mvc.perform(get("/api/categories/vendors").header("X-Request-Id", "test-request-0001"))
                .andExpect(header().string("X-Request-Id", "test-request-0001"));
        mvc.perform(get("/api/categories/vendors").header("X-Request-Id", "bad id <script>"))
                .andExpect(header().string("X-Request-Id", not(endsWith("<script>"))));
    }
}
