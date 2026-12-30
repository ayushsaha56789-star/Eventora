package com.eventora.admin;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.demo.DemoDataSeeder;
import com.jayway.jsonpath.JsonPath;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Helpers for the admin tools' tests. The database is shared, so tests make their own vendors and
 * customers, never change the demo accounts, and put back any setting they change and any vendor
 * they approve.
 */
public abstract class AdminTestSupport extends BookingTestSupport {

    @Autowired
    protected JdbcTemplate jdbcTemplate;

    private final List<Long> approvedVendors = new ArrayList<>();

    protected String admin() throws Exception {
        return bearer(loginDemo(DemoDataSeeder.ADMIN_EMAIL));
    }

    protected ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions patchJson(String url, String auth, String json) throws Exception {
        return mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions deleteAs(String url, String auth) throws Exception {
        return mvc.perform(delete(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    /** Registers a photographer in Pune (waiting for approval) and returns the access token. */
    protected String registerVendor(String email, String businessName) throws Exception {
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Test Vendor","email":"%s","password":"Passw0rd!",
                         "city":"Pune","businessName":"%s","vendorCategory":"photographers"}
                        """.formatted(email, businessName)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.accessToken");
    }

    protected long vendorProfileId(String email) {
        return jdbcTemplate.queryForObject("""
                SELECT vp.id FROM vendor_profiles vp JOIN users u ON u.id = vp.user_id WHERE u.email = ?""",
                Long.class, email);
    }

    /**
     * Marks a test vendor this test approves, so it is taken off the public list again afterwards.
     * All test classes share one database, and other suites count the approved demo vendors.
     */
    protected long unlistAfterTest(long vendorProfileId) {
        approvedVendors.add(vendorProfileId);
        return vendorProfileId;
    }

    @AfterEach
    void unlistApprovedVendors() {
        approvedVendors.forEach(id -> jdbcTemplate.update(
                "UPDATE vendor_profiles SET verification_status = 'SUSPENDED' WHERE id = ?", id));
    }

    protected long userId(String email) {
        return jdbcTemplate.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
    }

    protected void setSetting(String key, String value) throws Exception {
        putJson("/api/admin/settings", admin(), """
                {"values":{"%s":"%s"}}""".formatted(key, value))
                .andExpect(status().isOk());
    }

    protected static long id(String body, String path) {
        return ((Number) JsonPath.read(body, path)).longValue();
    }
}
