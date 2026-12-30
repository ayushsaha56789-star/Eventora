package com.eventora.admin;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.ai.AiDailyLimit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** Platform settings: reading, checking and saving them, and the sign-up switches. */
class AdminSettingsIntegrationTest extends AdminTestSupport {

    @Autowired
    private AiDailyLimit aiDailyLimit;

    @AfterEach
    void restoreDefaults() throws Exception {
        putJson("/api/admin/settings", admin(), """
                {"values":{"registration.customersOpen":"true","registration.vendorsOpen":"true",
                           "complaints.maxOpen":"5","ai.dailyLimit":"20"}}""")
                .andExpect(status().isOk());
    }

    @Test
    void settingsAreListedWithTheirLimitsAndDescriptions() throws Exception {
        String admin = admin();
        getAs("/api/admin/settings", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].key", contains("registration.customersOpen", "registration.vendorsOpen",
                        "complaints.maxOpen", "ai.dailyLimit")))
                .andExpect(jsonPath("$.data[?(@.key == 'ai.dailyLimit')].value").value(hasItem("20")))
                .andExpect(jsonPath("$.data[?(@.key == 'ai.dailyLimit')].type").value(hasItem("NUMBER")))
                .andExpect(jsonPath("$.data[?(@.key == 'ai.dailyLimit')].max").value(hasItem(200)))
                .andExpect(jsonPath("$.data[?(@.key == 'complaints.maxOpen')].min").value(hasItem(1)))
                .andExpect(jsonPath("$.data[0].description").value(org.hamcrest.Matchers.startsWith("New customers")));
        mvc.perform(get("/api/admin/settings").header(HttpHeaders.AUTHORIZATION, admin)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "hi"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].description").value(not(org.hamcrest.Matchers.startsWith("New"))));
    }

    @Test
    void unknownKeysAndBadValuesAreRefusedAndNothingIsSaved() throws Exception {
        String admin = admin();
        putJson("/api/admin/settings", admin, """
                {"values":{"complaints.maxOpen":"3","nope.unknown":"1"}}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("SETTING_UNKNOWN"))
                .andExpect(jsonPath("$.error.fields['nope.unknown']", notNullValue()));
        putJson("/api/admin/settings", admin, """
                {"values":{"complaints.maxOpen":"3","ai.dailyLimit":"201","registration.vendorsOpen":"maybe"}}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("SETTING_INVALID"))
                .andExpect(jsonPath("$.error.fields['ai.dailyLimit']", notNullValue()))
                .andExpect(jsonPath("$.error.fields['registration.vendorsOpen']", notNullValue()))
                .andExpect(jsonPath("$.error.fields['complaints.maxOpen']").doesNotExist());
        putJson("/api/admin/settings", admin, "{\"values\":{}}").andExpect(status().isBadRequest());
        getAs("/api/admin/settings", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.key == 'complaints.maxOpen')].value").value(hasItem("5")));

        putJson("/api/admin/settings", admin, """
                {"values":{"complaints.maxOpen":"3","ai.dailyLimit":"0"}}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Settings saved."))
                .andExpect(jsonPath("$.data[?(@.key == 'complaints.maxOpen')].value").value(hasItem("3")))
                .andExpect(jsonPath("$.data[?(@.key == 'ai.dailyLimit')].value").value(hasItem("0")))
                .andExpect(jsonPath("$.data[?(@.key == 'ai.dailyLimit')].updatedBy").value(hasItem(notNullValue())));
        getAs("/api/admin/activity-logs?action=SETTINGS_UPDATED&size=1", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].targetType").value("SETTING"));
    }

    @Test
    void theAiDailyLimitSettingSetsTheAssistantsLimitAtOnce() throws Exception {
        assertThat(aiDailyLimit.perUser()).isEqualTo(20);
        setSetting("ai.dailyLimit", "7");
        assertThat(aiDailyLimit.perUser()).isEqualTo(7);
        setSetting("ai.dailyLimit", "0");
        assertThat(aiDailyLimit.perUser()).isZero();
    }

    @Test
    void signUpsCanBeClosedForCustomersAndVendorsSeparately() throws Exception {
        setSetting("registration.customersOpen", "false");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Late Customer","email":"%s","password":"Passw0rd!"}
                        """.formatted(uniqueEmail("closed"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("REGISTRATION_CLOSED"));
        registerVendor(uniqueEmail("open-vendor"), "Still Open Studio");

        setSetting("registration.customersOpen", "true");
        setSetting("registration.vendorsOpen", "false");
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Late Vendor","email":"%s","password":"Passw0rd!",
                         "city":"Pune","businessName":"Late Studio","vendorCategory":"photographers"}
                        """.formatted(uniqueEmail("closed"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("REGISTRATION_CLOSED"));
        registerCustomer(uniqueEmail("open-customer"));
    }
}
