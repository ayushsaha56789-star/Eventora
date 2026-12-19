package com.eventora.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.support.IntegrationTest;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

class RoleAccessIntegrationTest extends IntegrationTest {

    @Test
    void adminStatsAreAdminOnly() throws Exception {
        mvc.perform(get("/api/admin/stats"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/stats").header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.CUSTOMER_EMAIL))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(get("/api/admin/stats").header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.VENDOR_EMAIL))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/stats").header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.ADMIN_EMAIL))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.usersByRole.ADMIN").value(Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.vendorsByStatus.APPROVED").value(11))
                .andExpect(jsonPath("$.data.eventCategories").value(35))
                .andExpect(jsonPath("$.data.vendorCategories").value(16))
                .andExpect(jsonPath("$.data.demoUsers").value(14));
    }

    @Test
    void vendorDashboardIsVendorOnly() throws Exception {
        mvc.perform(get("/api/vendors/me").header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.CUSTOMER_EMAIL))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/vendors/me").header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.VENDOR_EMAIL))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.businessName").value("Marigold Moments Decor"))
                .andExpect(jsonPath("$.data.verificationStatus").value("APPROVED"))
                .andExpect(jsonPath("$.data.packageCount").value(3))
                .andExpect(jsonPath("$.data.demo").value(true));
    }

    @Test
    void publicEndpointsNeedNoToken() throws Exception {
        mvc.perform(get("/api/home")).andExpect(status().isOk());
        mvc.perform(get("/api/vendors")).andExpect(status().isOk());
        mvc.perform(get("/api/vendors/saffron-table-catering-mumbai")).andExpect(status().isOk());
        // Public, so a bad request is a 400, not a 401.
        mvc.perform(get("/api/packages/compare")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/categories/events")).andExpect(status().isOk());
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
    }
}
