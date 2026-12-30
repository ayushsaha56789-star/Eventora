package com.eventora.admin;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;

/** Every admin endpoint refuses visitors, customers and vendors before doing anything. */
class AdminAccessIntegrationTest extends AdminTestSupport {

    private record Call(HttpMethod method, String path) {}

    private static final List<Call> CALLS = List.of(
            new Call(HttpMethod.GET, "/api/admin/stats"),
            new Call(HttpMethod.GET, "/api/admin/users"),
            new Call(HttpMethod.PATCH, "/api/admin/users/1/status"),
            new Call(HttpMethod.GET, "/api/admin/vendors"),
            new Call(HttpMethod.GET, "/api/admin/vendors/1"),
            new Call(HttpMethod.POST, "/api/admin/vendors/1/approve"),
            new Call(HttpMethod.POST, "/api/admin/vendors/1/reject"),
            new Call(HttpMethod.POST, "/api/admin/vendors/1/suspend"),
            new Call(HttpMethod.POST, "/api/admin/vendors/1/reinstate"),
            new Call(HttpMethod.GET, "/api/admin/categories/events"),
            new Call(HttpMethod.POST, "/api/admin/categories/events"),
            new Call(HttpMethod.PUT, "/api/admin/categories/events/1"),
            new Call(HttpMethod.DELETE, "/api/admin/categories/events/1"),
            new Call(HttpMethod.GET, "/api/admin/categories/vendors"),
            new Call(HttpMethod.POST, "/api/admin/categories/vendors"),
            new Call(HttpMethod.PUT, "/api/admin/categories/vendors/1"),
            new Call(HttpMethod.DELETE, "/api/admin/categories/vendors/1"),
            new Call(HttpMethod.GET, "/api/admin/bookings"),
            new Call(HttpMethod.GET, "/api/admin/payments"),
            new Call(HttpMethod.GET, "/api/admin/reviews"),
            new Call(HttpMethod.PATCH, "/api/admin/reviews/1/status"),
            new Call(HttpMethod.GET, "/api/admin/complaints"),
            new Call(HttpMethod.PATCH, "/api/admin/complaints/1"),
            new Call(HttpMethod.GET, "/api/admin/reports/signups"),
            new Call(HttpMethod.GET, "/api/admin/reports/bookings"),
            new Call(HttpMethod.GET, "/api/admin/reports/revenue"),
            new Call(HttpMethod.GET, "/api/admin/reports/categories"),
            new Call(HttpMethod.GET, "/api/admin/reports/cities"),
            new Call(HttpMethod.GET, "/api/admin/settings"),
            new Call(HttpMethod.PUT, "/api/admin/settings"),
            new Call(HttpMethod.GET, "/api/admin/activity-logs"));

    @Test
    void onlyAdminsGetIn() throws Exception {
        String customer = bearer(loginDemo(DemoDataSeeder.CUSTOMER_EMAIL));
        String vendor = bearer(loginDemo(DemoDataSeeder.VENDOR_EMAIL));
        for (Call call : CALLS) {
            mvc.perform(MockMvcRequestBuilders.request(call.method(), call.path()).contentType(MediaType.APPLICATION_JSON).content("{}"))
                    .andExpect(status().isUnauthorized());
            for (String auth : List.of(customer, vendor)) {
                mvc.perform(MockMvcRequestBuilders.request(call.method(), call.path()).header(HttpHeaders.AUTHORIZATION, auth)
                                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                        .andExpect(status().isForbidden());
            }
        }
    }
}
