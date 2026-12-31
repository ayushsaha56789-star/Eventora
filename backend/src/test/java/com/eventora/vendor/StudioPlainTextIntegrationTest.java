package com.eventora.vendor;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.validation.PlainText;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

/**
 * What a vendor writes for customers to read (profile, services, packages, calendar notes) refuses
 * the control and hidden formatting characters that could make a business name or price read
 * differently from what it says. Hindi, emoji and line breaks in longer texts still pass.
 */
class StudioPlainTextIntegrationTest extends StudioTestSupport {

    private long version(NewVendor vendor) throws Exception {
        String form = getAs("/api/vendors/me/profile", vendor.auth()).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(form, "$.data.version")).longValue();
    }

    /** Profile JSON; each text is put in as JSON, so {@code \\u202E} arrives as the character itself. */
    private static String profile(long version, String businessName, String tagline, String description,
                                  String area) {
        return """
                {"businessName":"%s","tagline":"%s","description":"%s","city":"Pune","yearsInBusiness":6,
                 "primaryCategory":"caterers","categories":["caterers"],"serviceAreas":["%s"],"version":%d}
                """.formatted(businessName, tagline, description, area, version);
    }

    @Test
    void theProfileRefusesHiddenCharactersInWhatCustomersRead() throws Exception {
        NewVendor vendor = newVendor("caterers");
        long version = version(vendor);

        // A right-to-left override, a line break in a one-line field, a bidi isolate and a zero-width space.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "Royal \\u202Esrerotac",
                "Fresh food\\nfor every party", "Menus \\u2066from\\u2069 \\u20B9500", "Mum\\u200Bbai"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.businessName").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.tagline").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.description").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields['serviceAreas[0]']").value(PlainText.MESSAGE));
        // A line separator is a line break too, so a one-line field refuses it.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "Royal\\u2028Caterers",
                "Fresh food", "Menus", "Mumbai"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.businessName").value(PlainText.MESSAGE));

        // Hindi, an emoji made with a zero-width joiner and line breaks in the description are ordinary text.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "\\u0936\\u093E\\u0939\\u0940 Caterers",
                "Fresh food \\uD83D\\uDC69\\u200D\\uD83C\\uDF73", "Menus for weddings.\\nTasting on request.",
                "Mumbai"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.businessName").value("\u0936\u093E\u0939\u0940 Caterers"))
                .andExpect(jsonPath("$.data.tagline").value("Fresh food \uD83D\uDC69\u200D\uD83C\uDF73"))
                .andExpect(jsonPath("$.data.description").value("Menus for weddings.\nTasting on request."));
    }

    @Test
    void servicesPackagesAndCalendarNotesRefuseHiddenCharacters() throws Exception {
        NewVendor vendor = newVendor("caterers");

        postJson("/api/services", vendor.auth(), """
                {"title":"Buffet \\u202Dfor 100","description":"Hot food\\u0007","categoryCode":"caterers",
                 "active":true}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.description").value(PlainText.MESSAGE));
        long service = addService(vendor.auth(), "Buffet", "caterers");

        postJson("/api/packages", vendor.auth(), """
                {"serviceId":%d,"name":"Gold\\uFEFF","price":1000,"priceUnit":"FIXED","active":true,
                 "inclusions":["Tea","Coffee\\nand juice"],"extraCharges":"Travel \\u202E0001"}""".formatted(service))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields['inclusions[1]']").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.extraCharges").value(PlainText.MESSAGE));
        postJson("/api/packages", vendor.auth(), """
                {"serviceId":%d,"name":"Gold","price":1000,"priceUnit":"FIXED","active":true,
                 "inclusions":["Tea","Coffee"],"extraCharges":"Travel outside Pune:\\n\\u20B9500"}""".formatted(service))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.extraCharges").value("Travel outside Pune:\n\u20B9500"));

        String day = "/api/vendors/me/calendar/" + nextDate();
        putJson(day, vendor.auth(), "{\"note\":\"Family \\u2067wedding\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").value(PlainText.MESSAGE));
        putJson(day, vendor.auth(), "{\"note\":\"Family wedding\"}").andExpect(status().isOk());
    }
}
