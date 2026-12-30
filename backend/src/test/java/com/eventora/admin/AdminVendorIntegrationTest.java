package com.eventora.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Approving, rejecting, suspending and reinstating vendors, and who hears about it. */
class AdminVendorIntegrationTest extends AdminTestSupport {

    @Test
    void aVendorGoesThroughEveryVerificationMove() throws Exception {
        String email = uniqueEmail("verify");
        String vendorAuth = bearer(registerVendor(email, "Verify Lens Studio"));
        long id = unlistAfterTest(vendorProfileId(email));
        String admin = admin();

        getAs("/api/admin/vendors?status=PENDING&q=" + email, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value((int) id))
                .andExpect(jsonPath("$.data.items[0].businessName").value("Verify Lens Studio"))
                .andExpect(jsonPath("$.data.items[0].primaryCategory.code").value("photographers"))
                .andExpect(jsonPath("$.data.items[0].accountStatus").value("ACTIVE"))
                .andExpect(jsonPath("$.data.items[0].actions", contains("APPROVE", "REJECT")));
        String slug = JsonPath.read(getAs("/api/admin/vendors/" + id, admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verificationStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.verifiedAt").value(nullValue()))
                .andExpect(jsonPath("$.data.history", empty()))
                .andReturn().getResponse().getContentAsString(), "$.data.slug");
        mvc.perform(get("/api/vendors/" + slug)).andExpect(status().isNotFound());

        // Rejecting needs a reason; suspending a vendor who isn't listed is refused.
        postJson("/api/admin/vendors/" + id + "/reject", admin, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.reason", notNullValue()));
        postJson("/api/admin/vendors/" + id + "/suspend", admin, "{\"reason\":\"Too many complaints\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_VERIFICATION_TRANSITION"));
        postJson("/api/admin/vendors/" + id + "/reject", admin, "{\"reason\":\"Add photos of your work.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verificationStatus").value("REJECTED"))
                .andExpect(jsonPath("$.data.actions", contains("APPROVE")));

        // Approving lists the vendor and sets the verification date; it works without a body.
        postEmpty("/api/admin/vendors/" + id + "/approve", admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Vendor approved."))
                .andExpect(jsonPath("$.data.verificationStatus").value("APPROVED"))
                .andExpect(jsonPath("$.data.verifiedAt", notNullValue()))
                .andExpect(jsonPath("$.data.actions", contains("SUSPEND")));
        mvc.perform(get("/api/vendors/" + slug)).andExpect(status().isOk());
        postEmpty("/api/admin/vendors/" + id + "/approve", admin)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_VERIFICATION_TRANSITION"));

        postJson("/api/admin/vendors/" + id + "/suspend", admin, "{\"reason\":\"Customers report no-shows.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verificationStatus").value("SUSPENDED"))
                .andExpect(jsonPath("$.data.actions", contains("REINSTATE")));
        mvc.perform(get("/api/vendors/" + slug)).andExpect(status().isNotFound());

        postEmpty("/api/admin/vendors/" + id + "/reinstate", admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verificationStatus").value("APPROVED"))
                // Newest first: every move is in the vendor's history with its reason.
                .andExpect(jsonPath("$.data.history[*].action",
                        contains("VENDOR_REINSTATED", "VENDOR_SUSPENDED", "VENDOR_APPROVED", "VENDOR_REJECTED")))
                .andExpect(jsonPath("$.data.history[1].details.reason").value("Customers report no-shows."))
                .andExpect(jsonPath("$.data.history[3].details.from").value("PENDING"))
                .andExpect(jsonPath("$.data.history[3].details.to").value("REJECTED"));
        mvc.perform(get("/api/vendors/" + slug)).andExpect(status().isOk());

        // The vendor was told each time, with the reason when there was one.
        String notes = getAs("/api/notifications?size=10", vendorAuth).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<String> types = JsonPath.read(notes, "$.data.items[*].type");
        List<String> titles = JsonPath.read(notes, "$.data.items[*].title");
        List<String> bodies = JsonPath.read(notes, "$.data.items[*].body");
        List<String> links = JsonPath.read(notes, "$.data.items[*].link");
        assertThat(types).containsExactly("VENDOR_STATUS_CHANGED", "VENDOR_STATUS_CHANGED", "VENDOR_STATUS_CHANGED",
                "VENDOR_STATUS_CHANGED");
        assertThat(titles).containsExactly("Your business is listed again", "Your business is suspended",
                "Your business is approved", "Your business wasn't approved");
        assertThat(bodies.get(1)).contains("Verify Lens Studio", "Customers report no-shows.");
        assertThat(bodies.get(3)).contains("Add photos of your work.");
        assertThat(links).containsOnly("/vendor");

        // The activity log has the four moves, with who made them.
        getAs("/api/admin/activity-logs?targetType=VENDOR&size=50", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].action",
                        contains("VENDOR_REINSTATED", "VENDOR_SUSPENDED", "VENDOR_APPROVED", "VENDOR_REJECTED")))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].targetLabel",
                        contains("Verify Lens Studio", "Verify Lens Studio", "Verify Lens Studio",
                                "Verify Lens Studio")))
                .andExpect(jsonPath("$.data.items[0].admin.fullName", notNullValue()));
    }

    @Test
    void theDetailCountsBookingsByStatusAndUnknownVendorsAreNotFound() throws Exception {
        String admin = admin();
        long marigold = jdbcTemplate.queryForObject("SELECT id FROM vendor_profiles WHERE slug = ?", Long.class,
                MARIGOLD);
        String body = getAs("/api/admin/vendors/" + marigold, admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.demo").value(true))
                .andExpect(jsonPath("$.data.categories", notNullValue()))
                .andExpect(jsonPath("$.data.serviceAreas", notNullValue()))
                .andReturn().getResponse().getContentAsString();
        java.util.Map<String, Integer> byStatus = JsonPath.read(body, "$.data.bookingsByStatus");
        long expected = jdbcTemplate.queryForObject("SELECT count(*) FROM bookings WHERE vendor_profile_id = ?",
                Long.class, marigold);
        assertThat(byStatus.values().stream().mapToLong(Integer::longValue).sum()).isEqualTo(expected);

        getAs("/api/admin/vendors/999999999", admin).andExpect(status().isNotFound());
        postEmpty("/api/admin/vendors/999999999/approve", admin).andExpect(status().isNotFound());
        getAs("/api/admin/vendors?status=WAITING", admin).andExpect(status().isBadRequest());
    }
}
