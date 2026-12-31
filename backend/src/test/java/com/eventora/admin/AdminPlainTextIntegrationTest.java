package com.eventora.admin;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.validation.PlainText;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Category names, the reasons an admin gives a vendor and the reasons anyone gives for reporting a
 * review refuse control and hidden formatting characters, as every other text does.
 */
class AdminPlainTextIntegrationTest extends AdminTestSupport {

    private static String code() {
        return "test-" + UUID.randomUUID().toString().substring(0, 8);
    }

    @Test
    void categoryNamesAndDescriptionsRefuseHiddenCharacters() throws Exception {
        String admin = admin();

        postJson("/api/admin/categories/events", admin, """
                {"code":"%s","groupCode":"PERSONAL","name":"Party\\u202E","description":"Only\\u2066 for tests",
                 "icon":"cake","trending":false,"sortOrder":900,"active":false}""".formatted(code()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.description").value(PlainText.MESSAGE));
        postJson("/api/admin/categories/vendors", admin, """
                {"code":"%s","name":"Tent\\nhouse","description":"Only for tests\\u200B","icon":"sparkles",
                 "sortOrder":900,"active":false}""".formatted(code()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.description").value(PlainText.MESSAGE));
    }

    @Test
    void reasonsRefuseHiddenCharactersButKeepLineBreaks() throws Exception {
        String email = uniqueEmail("plain");
        registerVendor(email, "Plain Text Studio");
        long id = unlistAfterTest(vendorProfileId(email));
        String admin = admin();

        postJson("/api/admin/vendors/" + id + "/reject", admin, "{\"reason\":\"Add \\u202Esotohp of your work.\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").value(PlainText.MESSAGE));
        getAs("/api/admin/vendors/" + id, admin).andExpect(jsonPath("$.data.verificationStatus").value("PENDING"));
        postJson("/api/admin/vendors/" + id + "/reject", admin,
                "{\"reason\":\"Add photos of your work.\\nAt least three.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verificationStatus").value("REJECTED"));

        // The reason is checked first, so no real review is needed to see a report refused.
        postJson("/api/reviews/999999999/flag", customer(), "{\"reason\":\"Not \\u2067true\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").value(PlainText.MESSAGE));
    }
}
