package com.eventora.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.EmbeddedPostgresConfiguration;
import com.eventora.demo.DemoDataSeeder;
import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Base for API tests: the full application with security, on an embedded PostgreSQL migrated by
 * Flyway and loaded with DEMO DATA. The context (and database) is shared by all subclasses, so
 * tests create their own users with unique emails instead of assuming an empty database.
 * Every request comes from 127.0.0.1, so the per-address sign-up and sign-in limits are raised
 * here (AuthControllerAddressLimitTest checks them).
 */
@SpringBootTest(properties = {
        "eventora.security.address-limits.max-sign-ups=1000000",
        "eventora.security.address-limits.max-sign-ins=1000000"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(EmbeddedPostgresConfiguration.class)
public abstract class IntegrationTest {

    @Autowired
    protected MockMvc mvc;

    protected static String uniqueEmail(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8) + "@example.test";
    }

    protected String login(String email, String password) throws Exception {
        String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.accessToken");
    }

    protected String loginDemo(String email) throws Exception {
        return login(email, DemoDataSeeder.DEMO_PASSWORD);
    }

    protected static String bearer(String token) {
        return "Bearer " + token;
    }

    /** Registers a customer and returns the access token. */
    protected String registerCustomer(String email) throws Exception {
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Test Customer","email":"%s","password":"Passw0rd!","city":"Pune"}
                        """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.accessToken");
    }
}
