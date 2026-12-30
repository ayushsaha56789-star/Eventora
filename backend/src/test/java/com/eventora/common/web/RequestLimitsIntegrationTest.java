package com.eventora.common.web;

import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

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

    /** A chunked body declares no length, so it is counted as it is read and refused once past the limit. */
    @Test
    void aHugeBodyWithoutALengthIsRefusedAsTooLargeToo() throws Exception {
        String name = "a".repeat(600 * 1024);
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"%s","email":"%s","password":"Passw0rd!"}
                        """.formatted(name, uniqueEmail("chunked"))).with(withoutLength()))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(header().string("Connection", "close"))
                .andExpect(jsonPath("$.error.code").value("PAYLOAD_TOO_LARGE"))
                .andExpect(jsonPath("$.error.message").value(RequestBodyLimitFilter.TOO_LARGE_MESSAGE))
                .andExpect(jsonPath("$.path").value("/api/auth/register"));
    }

    @Test
    void aSmallBodyWithoutALengthIsReadAsUsual() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Asha Rao","email":"%s","password":"Passw0rd!"}
                        """.formatted(uniqueEmail("chunked-ok"))).with(withoutLength()))
                .andExpect(status().isCreated());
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

    /** Sends the body as a client would send it chunked: the same bytes, but no Content-Length. */
    private static RequestPostProcessor withoutLength() {
        return built -> {
            MockHttpServletRequest chunked = new MockHttpServletRequest(built.getServletContext(), built.getMethod(),
                    built.getRequestURI()) {
                @Override
                public int getContentLength() {
                    return -1;
                }

                @Override
                public long getContentLengthLong() {
                    return -1;
                }
            };
            chunked.setContextPath(built.getContextPath());
            chunked.setServletPath(built.getServletPath());
            chunked.setPathInfo(built.getPathInfo());
            chunked.setContentType(built.getContentType());
            chunked.setCharacterEncoding(built.getCharacterEncoding());
            chunked.setContent(built.getContentAsByteArray());
            chunked.addHeader("Transfer-Encoding", "chunked");
            return chunked;
        };
    }
}
