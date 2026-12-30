package com.eventora.admin;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** Listing accounts, and suspending and reactivating them. */
class AdminUserIntegrationTest extends AdminTestSupport {

    @Test
    void suspendingEndsSessionsAndBlocksSignInUntilReactivated() throws Exception {
        String email = uniqueEmail("suspend");
        String refresh = cookie(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"accountType":"CUSTOMER","fullName":"Suspend Me","email":"%s","password":"Passw0rd!",
                                 "city":"Pune","rememberMe":true}""".formatted(email)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getHeaders(HttpHeaders.SET_COOKIE));
        long id = userId(email);
        String admin = admin();

        getAs("/api/admin/users?role=CUSTOMER&q=" + email.toUpperCase(), admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value((int) id))
                .andExpect(jsonPath("$.data.items[0].fullName").value("Suspend Me"))
                .andExpect(jsonPath("$.data.items[0].city").value("Pune"))
                .andExpect(jsonPath("$.data.items[0].status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.items[0].bookingCount").value(0));

        patchJson("/api/admin/users/" + id + "/status", admin, "{\"status\":\"SUSPENDED\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").exists());
        patchJson("/api/admin/users/" + id + "/status", admin, "{\"status\":\"SUSPENDED\",\"reason\":\"Spam requests\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Account suspended."))
                .andExpect(jsonPath("$.data.status").value("SUSPENDED"));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"Passw0rd!\"}".formatted(email)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        mvc.perform(post("/api/auth/refresh").header("X-Requested-With", "XMLHttpRequest")
                        .cookie(new Cookie("ev_refresh", refresh)))
                .andExpect(status().isUnauthorized());

        // Setting the status it already has changes nothing and isn't logged again.
        patchJson("/api/admin/users/" + id + "/status", admin, "{\"status\":\"SUSPENDED\",\"reason\":\"Again\"}")
                .andExpect(status().isOk());
        patchJson("/api/admin/users/" + id + "/status", admin, "{\"status\":\"ACTIVE\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Account active."))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));
        login(email, "Passw0rd!");

        getAs("/api/admin/activity-logs?targetType=USER&size=50", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].action")
                        .value(org.hamcrest.Matchers.contains("USER_REACTIVATED", "USER_SUSPENDED")))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + " && @.action == 'USER_SUSPENDED')]"
                        + ".details.reason").value(org.hamcrest.Matchers.contains("Spam requests")));
        getAs("/api/admin/activity-logs?action=USER_SUSPENDED&size=5", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].action")
                        .value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is("USER_SUSPENDED"))));
    }

    @Test
    void adminsCantChangeTheirOwnAccountAndBadInputIsRefused() throws Exception {
        String admin = admin();
        long adminId = userId(DemoDataSeeder.ADMIN_EMAIL);
        patchJson("/api/admin/users/" + adminId + "/status", admin, "{\"status\":\"SUSPENDED\",\"reason\":\"Testing\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CANNOT_CHANGE_SELF"));
        patchJson("/api/admin/users/" + adminId + "/status", admin, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.status").exists());
        patchJson("/api/admin/users/999999999/status", admin, "{\"status\":\"ACTIVE\"}")
                .andExpect(status().isNotFound());
        getAs("/api/admin/users?q=" + "x".repeat(101), admin)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.q").exists());
        // % and _ in a search are matched as themselves.
        mvc.perform(get("/api/admin/users").header(HttpHeaders.AUTHORIZATION, admin).param("q", "%"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(0));
        mvc.perform(get("/api/admin/users").header(HttpHeaders.AUTHORIZATION, admin)
                        .param("role", "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].email").value(org.hamcrest.Matchers.hasItem(DemoDataSeeder.ADMIN_EMAIL)));
    }

    private static String cookie(java.util.Collection<String> setCookies) {
        String setCookie = setCookies.stream().filter(c -> c.startsWith("ev_refresh=")).findFirst().orElseThrow();
        return setCookie.substring(setCookie.indexOf('=') + 1, setCookie.indexOf(';'));
    }
}
