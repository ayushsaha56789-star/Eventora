package com.eventora.admin;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.vendor.StudioTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Review moderation: customers and vendors report a review, which stays shown as FLAGGED until an
 * admin keeps or hides it; hiding takes the review out of the vendor's rating, and every answer
 * resolves the open reports and is logged.
 */
class ReviewModerationIntegrationTest extends StudioTestSupport {

    private static final String REPORT = "{\"reason\":\"%s\"}";

    private String admin() throws Exception {
        return bearer(loginDemo(DemoDataSeeder.ADMIN_EMAIL));
    }

    private ResultActions patchJson(String url, String auth, String json) throws Exception {
        return mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long review(String customer, NewVendor vendor, long pkg, int rating, String body) throws Exception {
        long booking = completedBooking(customer, vendor, pkg);
        return id(postJson("/api/reviews", customer, """
                {"bookingId":%d,"rating":%d,"body":"%s"}
                """.formatted(booking, rating, body)).andExpect(status().isCreated()));
    }

    private String businessName(NewVendor vendor) {
        return jdbc().queryForObject("select business_name from vendor_profiles where id = ?", String.class, vendor.id());
    }

    @Test
    void aReportedReviewStaysShownUntilAnAdminKeepsOrHidesIt() throws Exception {
        NewVendor vendor = newVendor("caterers");
        long service = addService(vendor.auth(), "Buffet", "caterers");
        long pkg = addPackage(vendor.auth(), service, "Buffet for 50", 15000);
        String asha = customerNamed("Asha Verma");
        String ravi = customerNamed("Ravi Kumar");
        String meena = customerNamed("Meena Iyer");
        String admin = admin();

        long reported = review(asha, vendor, pkg, 1, "The food never arrived and nobody answered the phone.");
        long other = review(ravi, vendor, pkg, 5, "Lovely food, on time, and the team cleaned up after.");
        String flag = "/api/reviews/" + reported + "/flag";

        // Who can report, and how.
        mvc.perform(post(flag).contentType(MediaType.APPLICATION_JSON).content(REPORT.formatted("Not true")))
                .andExpect(status().isUnauthorized());
        postJson(flag, admin, REPORT.formatted("Not true")).andExpect(status().isForbidden());
        postJson(flag, asha, REPORT.formatted("Not true"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CANNOT_REPORT_OWN_REVIEW"));
        postJson(flag, ravi, REPORT.formatted("  "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").isString());
        postJson(flag, ravi, REPORT.formatted("x".repeat(501)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").isString());
        postJson("/api/reviews/999999999/flag", ravi, REPORT.formatted("Not true")).andExpect(status().isNotFound());

        postJson(flag, ravi, REPORT.formatted("  This booking never happened.  "))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Thank you. An admin will look at this review."))
                .andExpect(jsonPath("$.data.reviewId").value((int) reported))
                .andExpect(jsonPath("$.data.status").value("FLAGGED"));
        postJson(flag, ravi, REPORT.formatted("Again"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("ALREADY_REPORTED"));
        postJson(flag, vendor.auth(), REPORT.formatted("Rude and untrue."))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("FLAGGED"));

        // A flagged review is still shown and still counts.
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews"))
                .andExpect(jsonPath("$.data.reviews.totalItems").value(2))
                .andExpect(jsonPath("$.data.summary.average").value(3.0));

        // Admins see reported reviews first, with the open reports.
        // The business name ends with a word no other vendor has.
        String name = businessName(vendor);
        String q = "?q=" + name.substring(name.lastIndexOf(' ') + 1);
        getAs("/api/admin/reviews" + q, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value((int) reported))
                .andExpect(jsonPath("$.data.items[0].status").value("FLAGGED"))
                .andExpect(jsonPath("$.data.items[0].reportCount").value(2))
                .andExpect(jsonPath("$.data.items[0].lastReportReason").value("Rude and untrue."))
                .andExpect(jsonPath("$.data.items[0].customerName").value("Asha Verma"))
                .andExpect(jsonPath("$.data.items[0].vendorSlug").value(vendor.slug()))
                .andExpect(jsonPath("$.data.items[0].bookingRef").isString())
                .andExpect(jsonPath("$.data.items[0].verified").value(true))
                .andExpect(jsonPath("$.data.items[0].rating").value(1))
                .andExpect(jsonPath("$.data.items[0].demo").value(false))
                .andExpect(jsonPath("$.data.items[1].id").value((int) other))
                .andExpect(jsonPath("$.data.items[1].status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.items[1].reportCount").value(0))
                .andExpect(jsonPath("$.data.items[1].lastReportReason").doesNotExist());
        getAs("/api/admin/reviews" + q + "&status=PUBLISHED", admin)
                .andExpect(jsonPath("$.data.items[*].id", contains((int) other)));
        getAs("/api/admin/reviews?q=NOBODY&size=50", admin)
                .andExpect(jsonPath("$.data.items[*].id", hasItem((int) reported)))
                .andExpect(jsonPath("$.data.items[*].id", not(hasItem((int) other))));

        // Hiding needs a note; only HIDDEN and PUBLISHED can be set.
        String setStatus = "/api/admin/reviews/" + reported + "/status";
        patchJson(setStatus, vendor.auth(), "{\"status\":\"HIDDEN\",\"note\":\"Fake\"}").andExpect(status().isForbidden());
        patchJson(setStatus, admin, "{\"status\":\"HIDDEN\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").isString());
        patchJson(setStatus, admin, "{\"status\":\"FLAGGED\",\"note\":\"Looks fine\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.status").value("Choose HIDDEN or PUBLISHED."));
        patchJson("/api/admin/reviews/999999999/status", admin, "{\"status\":\"PUBLISHED\"}")
                .andExpect(status().isNotFound());

        patchJson(setStatus, admin, "{\"status\":\"HIDDEN\",\"note\":\"  No such booking took place.  \"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Review hidden."))
                .andExpect(jsonPath("$.data.status").value("HIDDEN"))
                .andExpect(jsonPath("$.data.reportCount").value(0))
                .andExpect(jsonPath("$.data.lastReportReason").doesNotExist());
        patchJson(setStatus, admin, "{\"status\":\"HIDDEN\",\"note\":\"Again\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_REVIEW_STATUS"));

        // Hidden: not shown, not counted, and can't be reported.
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews"))
                .andExpect(jsonPath("$.data.reviews.items[*].id", contains((int) other)))
                .andExpect(jsonPath("$.data.summary.average").value(5.0))
                .andExpect(jsonPath("$.data.summary.count").value(1));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.ratingAvg").value(5.0))
                .andExpect(jsonPath("$.data.reviewCount").value(1));
        postJson(flag, meena, REPORT.formatted("Not true")).andExpect(status().isNotFound());

        // Publishing it again brings it back into the rating.
        patchJson(setStatus, admin, "{\"status\":\"PUBLISHED\",\"note\":null}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Review published."))
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"));
        patchJson(setStatus, admin, "{\"status\":\"PUBLISHED\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_REVIEW_STATUS"));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.ratingAvg").value(3.0))
                .andExpect(jsonPath("$.data.reviewCount").value(2));

        // Each person reports a review once, even after an answer; someone new can, and the admin
        // keeps it: only the new report was open.
        postJson(flag, ravi, REPORT.formatted("Still untrue")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("ALREADY_REPORTED"));
        postJson(flag, meena, REPORT.formatted("Sounds made up")).andExpect(status().isCreated());
        getAs("/api/admin/reviews?status=FLAGGED" + q.replace('?', '&'), admin)
                .andExpect(jsonPath("$.data.items[0].reportCount").value(1))
                .andExpect(jsonPath("$.data.items[0].lastReportReason").value("Sounds made up"));
        patchJson(setStatus, admin, "{\"status\":\"PUBLISHED\",\"note\":\"Checked the booking; it took place.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.reportCount").value(0));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.reviewCount").value(2));

        // Every answer is in the activity log, newest first, with what changed.
        String label = "Review of " + businessName(vendor) + " by Asha Verma";
        getAs("/api/admin/activity-logs?targetType=REVIEW&size=50", admin)
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + reported + ")].action", contains(
                        "REVIEW_PUBLISHED", "REVIEW_PUBLISHED", "REVIEW_HIDDEN")))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + reported + ")].targetLabel",
                        contains(label, label, label)))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + reported + ")].details.from", contains(
                        "FLAGGED", "HIDDEN", "FLAGGED")))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + reported + ")].details.reportsResolved", contains(
                        1, 0, 2)))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + reported + " && @.action == 'REVIEW_HIDDEN')].details.note",
                        contains("No such booking took place.")));
        jdbc().query("select count(*) from review_reports where review_id = ? and resolved_at is null",
                rs -> {
                    org.assertj.core.api.Assertions.assertThat(rs.getLong(1)).isZero();
                }, reported);
    }

    @Test
    void theAdminListChecksItsFilters() throws Exception {
        String admin = admin();
        getAs("/api/admin/reviews?status=GONE", admin).andExpect(status().isBadRequest());
        getAs("/api/admin/reviews?size=51", admin).andExpect(status().isBadRequest());
        getAs("/api/admin/reviews?q=" + "x".repeat(101), admin)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.q").isString());
        getAs("/api/admin/reviews?status=HIDDEN&size=50", admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.status != 'HIDDEN')]", hasSize(0)))
                .andExpect(jsonPath("$.data.page", is(0)));
    }
}
