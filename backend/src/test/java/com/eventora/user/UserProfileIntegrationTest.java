package com.eventora.user;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

class UserProfileIntegrationTest extends IntegrationTest {

    @Test
    void customerUpdatesOwnProfile() throws Exception {
        String token = registerCustomer(uniqueEmail("prof"));
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\" New Name \",\"phone\":\"+91 98765 43210\",\"city\":\"Nagpur\",\"preferredLanguage\":\"hi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Profile updated."))
                .andExpect(jsonPath("$.data.fullName").value("New Name"))
                .andExpect(jsonPath("$.data.phone").value("+91 98765 43210"))
                .andExpect(jsonPath("$.data.customer.city").value("Nagpur"))
                .andExpect(jsonPath("$.data.preferredLanguage").value("hi"));

        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(token))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.phone").doesNotExist())
                .andExpect(jsonPath("$.data.fullName").value("New Name"));

        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(jsonPath("$.data.customer.city").value("Nagpur"));
    }

    @Test
    void rejectsInvalidUpdates() throws Exception {
        String token = registerCustomer(uniqueEmail("bad"));
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(token))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fullName\":\"   \",\"preferredLanguage\":\"de\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.fullName").exists())
                .andExpect(jsonPath("$.error.fields.preferredLanguage").exists());

        String vendorToken = loginDemo(DemoDataSeeder.VENDOR_EMAIL);
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(vendorToken))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"city\":\"Goa\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.city").exists());
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer(vendorToken)))
                .andExpect(jsonPath("$.data.vendor.slug").value("marigold-moments-decor-pune"))
                .andExpect(jsonPath("$.data.vendor.city").value("Pune"))
                .andExpect(jsonPath("$.data.customer").doesNotExist());
    }
}
