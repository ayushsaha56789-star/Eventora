package com.eventora.common.web;

import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Limits found by the B7 security review and memory check, through the whole app. */
class RequestLimitsIntegrationTest extends IntegrationTest {

    /** 25 Hindi letters are 75 bytes in UTF-8: over bcrypt's 72, though only 27 characters. */
    private static final String LONG_HINDI_PASSWORD = "क".repeat(25) + "a1";

    @Test
    void aHugeBodyIsRefusedBeforeItIsRead() throws Exception {
        String name = "a".repeat(600 * 1024);
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"%s","email":"%s","password":"Passw0rd!"}
                        """.formatted(name, uniqueEmail("big"))))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(header().string("X-Request-Id", notNullValue()))
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("PAYLOAD_TOO_LARGE"))
                .andExpect(jsonPath("$.path").value("/api/auth/register"));
    }

    @Test
    void aPasswordOverSeventyTwoBytesIsAFieldErrorNotAServerError() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Asha Rao","email":"%s","password":"%s"}
                        """.formatted(uniqueEmail("hindi"), LONG_HINDI_PASSWORD)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.password", notNullValue()));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("""
                        {"email":"%s","password":"%s"}
                        """.formatted(uniqueEmail("hindi"), LONG_HINDI_PASSWORD)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.password", notNullValue()));
    }

    @Test
    void aHindiPasswordWithinSeventyTwoBytesStillWorks() throws Exception {
        String email = uniqueEmail("hindi-ok");
        String password = "क".repeat(20) + "a1";
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Asha Rao","email":"%s","password":"%s"}
                        """.formatted(email, password)))
                .andExpect(status().isCreated());
        login(email, password);
    }

    @Test
    void aNameMustBeOneLine() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Asha\\nRao","email":"%s","password":"Passw0rd!"}
                        """.formatted(uniqueEmail("lines"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.fullName").value("Enter your name on one line."));
    }
}
