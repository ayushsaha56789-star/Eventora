package com.eventora.complaint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.admin.AdminTestSupport;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** Raising complaints, the open-complaint limit, and how admins move them along. */
class ComplaintIntegrationTest extends AdminTestSupport {

    @AfterEach
    void restoreTheLimit() throws Exception {
        setSetting("complaints.maxOpen", "5");
    }

    private static String complaint(Long bookingId, String subject) {
        return """
                {"bookingId":%s,"subject":"%s","description":"The decorator arrived two hours late."}"""
                .formatted(bookingId, subject);
    }

    @Test
    void customersAndVendorsRaiseComplaintsAboutTheirOwnBookings() throws Exception {
        String customerEmail = uniqueEmail("complain");
        String customer = bearer(registerCustomer(customerEmail));
        long event = createEvent(customer, nextDate(), 30);
        long booking = request(customer, event, MARIGOLD, null, null, null);
        String ref = jdbcTemplate.queryForObject("SELECT booking_ref FROM bookings WHERE id = ?", String.class, booking);

        postJson("/api/complaints", customer, complaint(booking, "Late arrival"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("OPEN"))
                .andExpect(jsonPath("$.data.subject").value("Late arrival"))
                .andExpect(jsonPath("$.data.bookingId").value((int) booking))
                .andExpect(jsonPath("$.data.bookingRef").value(ref))
                .andExpect(jsonPath("$.data.otherPartyName").value("Marigold Moments Decor"))
                .andExpect(jsonPath("$.data.resolution").value(nullValue()));
        postJson("/api/complaints", customer, complaint(null, "General question"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.bookingRef").value(nullValue()))
                .andExpect(jsonPath("$.data.otherPartyName").value(nullValue()));

        // The vendor sees the customer as the other side.
        String vendor = vendor(MARIGOLD_LOGIN);
        postJson("/api/complaints", vendor, complaint(booking, "Customer changed the venue"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.otherPartyName").value("Test Customer"));

        // Someone else's booking, or one that doesn't exist, isn't found.
        postJson("/api/complaints", customer(), complaint(booking, "Not mine")).andExpect(status().isNotFound());
        postJson("/api/complaints", customer, complaint(999999999L, "No booking")).andExpect(status().isNotFound());

        getAs("/api/complaints/mine", customer).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.size").value(10))
                .andExpect(jsonPath("$.data.totalItems").value(2))
                .andExpect(jsonPath("$.data.items[*].subject", contains("General question", "Late arrival")));
    }

    @Test
    void complaintsAreChecked() throws Exception {
        String customer = customer();
        postJson("/api/complaints", customer, """
                {"subject":"   ","description":"short"}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.subject", notNullValue()))
                .andExpect(jsonPath("$.error.fields.description", notNullValue()));
        postJson("/api/complaints", customer, """
                {"subject":"%s","description":"%s"}""".formatted("s".repeat(121), "d".repeat(2001)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.subject", notNullValue()))
                .andExpect(jsonPath("$.error.fields.description", notNullValue()));
        // Spaces around the text don't count.
        postJson("/api/complaints", customer, """
                {"subject":"  Trimmed  ","description":"  Ten chars!  "}""")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.subject").value("Trimmed"))
                .andExpect(jsonPath("$.data.description").value("Ten chars!"));

        // Only customers and vendors raise complaints.
        postJson("/api/complaints", admin(), complaint(null, "Admin")).andExpect(status().isForbidden());
        mvc.perform(post("/api/complaints").contentType(MediaType.APPLICATION_JSON).content(complaint(null, "Anon")))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/complaints/mine")).andExpect(status().isUnauthorized());
    }

    @Test
    void anAccountCanHaveOnlySoManyOpenComplaints() throws Exception {
        setSetting("complaints.maxOpen", "2");
        String customer = customer();
        long first = id(postJson("/api/complaints", customer, complaint(null, "First"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.data.id");
        postJson("/api/complaints", customer, complaint(null, "Second")).andExpect(status().isCreated());
        postJson("/api/complaints", customer, complaint(null, "Third"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("COMPLAINT_LIMIT"));

        // Once one is closed there is room again; other accounts aren't affected.
        patchJson("/api/admin/complaints/" + first, admin(), "{\"action\":\"CLOSE\"}").andExpect(status().isOk());
        postJson("/api/complaints", customer, complaint(null, "Third")).andExpect(status().isCreated());
        postJson("/api/complaints", customer(), complaint(null, "Someone else")).andExpect(status().isCreated());
    }

    @Test
    void adminsTakeResolveCloseAndReopenComplaints() throws Exception {
        String customer = customer();
        String subject = "Refund " + java.util.UUID.randomUUID().toString().substring(0, 8);
        long id = id(postJson("/api/complaints", customer, complaint(null, subject))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.data.id");
        String admin = admin();
        String url = "/api/admin/complaints/" + id;

        mvc.perform(get("/api/admin/complaints").header(HttpHeaders.AUTHORIZATION, admin).param("q", subject))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(1))
                .andExpect(jsonPath("$.data.items[0].status").value("OPEN"))
                .andExpect(jsonPath("$.data.items[0].raisedBy.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.data.items[0].raisedBy.fullName").value("Test Customer"))
                .andExpect(jsonPath("$.data.items[0].assignedAdmin").value(nullValue()))
                .andExpect(jsonPath("$.data.items[0].actions", contains("TAKE", "CLOSE")));

        patchJson(url, admin, "{\"action\":\"RESOLVE\",\"note\":\"Refunded\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_COMPLAINT_TRANSITION"));
        patchJson(url, admin, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.action", notNullValue()));
        patchJson(url, admin, "{\"action\":\"TAKE\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Complaint taken."))
                .andExpect(jsonPath("$.data.status").value("IN_REVIEW"))
                .andExpect(jsonPath("$.data.assignedAdmin.fullName", notNullValue()))
                .andExpect(jsonPath("$.data.actions", contains("RESOLVE", "CLOSE")));
        patchJson(url, admin, "{\"action\":\"RESOLVE\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note", notNullValue()));
        patchJson(url, admin, "{\"action\":\"RESOLVE\",\"note\":\"The vendor refunded the advance.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("RESOLVED"))
                .andExpect(jsonPath("$.data.resolution").value("The vendor refunded the advance."))
                .andExpect(jsonPath("$.data.actions", contains("REOPEN")));
        getAs("/api/complaints/mine", customer).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].status").value("RESOLVED"))
                .andExpect(jsonPath("$.data.items[0].resolution").value("The vendor refunded the advance."));

        patchJson(url, admin, "{\"action\":\"REOPEN\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("OPEN"))
                .andExpect(jsonPath("$.data.resolution").value(nullValue()))
                .andExpect(jsonPath("$.data.assignedAdmin").value(nullValue()));
        patchJson(url, admin, "{\"action\":\"CLOSE\",\"note\":\"Duplicate of another complaint.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CLOSED"));
        patchJson(url, admin, "{\"action\":\"CLOSE\"}").andExpect(status().isConflict());
        patchJson("/api/admin/complaints/999999999", admin, "{\"action\":\"TAKE\"}").andExpect(status().isNotFound());

        // The customer heard about the resolution and the closing.
        String notes = getAs("/api/notifications", customer).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<String> types = JsonPath.read(notes, "$.data.items[*].type");
        List<String> bodies = JsonPath.read(notes, "$.data.items[*].body");
        List<String> links = JsonPath.read(notes, "$.data.items[*].link");
        assertThat(types).containsExactly("COMPLAINT_UPDATED", "COMPLAINT_UPDATED");
        assertThat(bodies.get(0)).contains(subject, "Duplicate of another complaint.");
        assertThat(bodies.get(1)).contains(subject, "The vendor refunded the advance.");
        assertThat(links).containsOnly("/app/complaints");

        getAs("/api/admin/activity-logs?targetType=COMPLAINT&size=50", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].action", contains(
                        "COMPLAINT_CLOSED", "COMPLAINT_REOPENED", "COMPLAINT_RESOLVED", "COMPLAINT_TAKEN")))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].targetLabel",
                        contains(subject, subject, subject, subject)));
    }

    @Test
    void vendorsAreSentToTheirOwnComplaintsPageAndFiltersWork() throws Exception {
        String email = uniqueEmail("complain-vendor");
        String vendor = bearer(registerVendor(email, "Complaining Studio"));
        long id = id(postJson("/api/complaints", vendor, complaint(null, "Payout question"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.data.id");
        String admin = admin();
        patchJson("/api/admin/complaints/" + id, admin, "{\"action\":\"CLOSE\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.raisedBy.role").value("VENDOR"))
                .andExpect(jsonPath("$.data.resolution").value(nullValue()));
        getAs("/api/notifications", vendor).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].type").value("COMPLAINT_UPDATED"))
                .andExpect(jsonPath("$.data.items[0].link").value("/vendor/complaints"));

        mvc.perform(get("/api/admin/complaints").header(HttpHeaders.AUTHORIZATION, admin)
                        .param("status", "CLOSED").param("q", email))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].id", contains((int) id)));
        mvc.perform(get("/api/admin/complaints").header(HttpHeaders.AUTHORIZATION, admin)
                        .param("status", "OPEN").param("q", email))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", empty()));
    }
}
