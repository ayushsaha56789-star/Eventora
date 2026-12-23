package com.eventora.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Paying a vendor by UPI: the vendor adds a UPI ID, and only the booking's customer sees it, only
 * while a payment is due. The payment itself happens in the customer's UPI app, outside Eventora.
 */
class UpiPaymentIntegrationTest extends BookingTestSupport {

    @Autowired
    private DataSource dataSource;

    private JdbcTemplate jdbc;

    /** Vendors this test approved. They go back to pending afterwards: other tests count approved vendors. */
    private final List<String> approvedEmails = new ArrayList<>();

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
    }

    @AfterEach
    void unapprove() {
        for (String email : approvedEmails) {
            jdbc.update("""
                    update vendor_profiles set verification_status = 'PENDING', verified_at = null
                    where user_id = (select id from users where email = ?)""", email);
        }
    }

    @Test
    void theCustomerSeesTheVendorsUpiIdOnlyWhileAPaymentIsDue() throws Exception {
        String businessName = "Upi Test Decor " + UUID.randomUUID().toString().substring(0, 6);
        String vendor = registerApprovedVendor(businessName);
        String slug = JsonPath.read(updateProfile(vendor, "{\"upiId\":\"Asha.Decor@OkHdfcBank\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.vendor.upiId").value("asha.decor@okhdfcbank"))
                .andReturn().getResponse().getContentAsString(), "$.data.vendor.slug");

        String customer = customer();
        long id = request(customer, createEvent(customer, nextDate(), 60), slug, null, null, null);
        // Nothing agreed yet, so nothing to pay.
        getAs("/api/bookings/" + id, customer).andExpect(jsonPath("$.data.upi").doesNotExist());

        long quotation = quote(vendor, id, "4000", "1000");
        postEmpty("/api/quotations/" + quotation + "/accept", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.upi.upiId").value("asha.decor@okhdfcbank"))
                .andExpect(jsonPath("$.data.upi.payeeName").value(businessName));
        // The vendor's own view, other customers and the public profile never carry it.
        getAs("/api/bookings/" + id, vendor)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.upi").doesNotExist());
        getAs("/api/bookings/" + id, customer()).andExpect(status().isNotFound());
        String publicProfile = mvc.perform(get("/api/vendors/" + slug)).andReturn().getResponse().getContentAsString();
        assertThat(publicProfile).doesNotContain("okhdfcbank");

        // A UPI payment is recorded like any other and waits for the vendor.
        long paid = pay(customer, id, "1000", "ADVANCE");
        getAs("/api/bookings/" + id, customer)
                .andExpect(jsonPath("$.data.payments[0].status").value("RECORDED"))
                .andExpect(jsonPath("$.data.upi.upiId").value("asha.decor@okhdfcbank"));
        postEmpty("/api/payments/" + paid + "/confirm", vendor).andExpect(status().isOk());
        pay(vendor, id, "3000", "FINAL");
        // Paid in full: no payment is due, so no UPI ID.
        getAs("/api/bookings/" + id, customer)
                .andExpect(jsonPath("$.data.booking.balanceDue").value(0.00))
                .andExpect(jsonPath("$.data.upi").doesNotExist());
    }

    @Test
    void theUpiIdIsHiddenWhenTheVendorIsNoLongerApprovedOrRemovesIt() throws Exception {
        String vendor = registerApprovedVendor("Upi Hidden Decor " + UUID.randomUUID().toString().substring(0, 6));
        String slug = JsonPath.read(updateProfile(vendor, "{\"upiId\":\"hidden.decor@ybl\"}")
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(), "$.data.vendor.slug");
        String customer = customer();
        long id = request(customer, createEvent(customer, nextDate(), 30), slug, null, null, null);
        postEmpty("/api/quotations/" + quote(vendor, id, "2000", "500") + "/accept", customer)
                .andExpect(jsonPath("$.data.upi.upiId").value("hidden.decor@ybl"));

        jdbc.update("update vendor_profiles set verification_status = 'SUSPENDED' where slug = ?", slug);
        getAs("/api/bookings/" + id, customer).andExpect(jsonPath("$.data.upi").doesNotExist());
        jdbc.update("update vendor_profiles set verification_status = 'APPROVED' where slug = ?", slug);
        getAs("/api/bookings/" + id, customer).andExpect(jsonPath("$.data.upi.upiId").value("hidden.decor@ybl"));

        updateProfile(vendor, "{\"upiId\":\"\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.vendor.upiId").doesNotExist());
        getAs("/api/bookings/" + id, customer).andExpect(jsonPath("$.data.upi").doesNotExist());
    }

    @Test
    void onlyRealVendorsCanAddAUpiIdAndItMustLookLikeOne() throws Exception {
        String vendor = registerApprovedVendor("Upi Check Decor " + UUID.randomUUID().toString().substring(0, 6));
        for (String bad : new String[] {"no-at-sign", "a@b", "name@ok hdfc", "@okaxis", "name@ok.axis", " name@okaxis"}) {
            updateProfile(vendor, "{\"upiId\":\"%s\"}".formatted(bad))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.fields.upiId").exists());
        }
        updateProfile(customer(), "{\"upiId\":\"asha@okaxis\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.upiId").value("Only vendors take payments by UPI."));
        // Anyone can sign in to a demo vendor, so a UPI ID there could take a stranger's money.
        updateProfile(vendor(MARIGOLD_LOGIN), "{\"upiId\":\"asha@okaxis\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.upiId").exists());
        DataIntegrityViolationException refused = catchThrowableOfType(DataIntegrityViolationException.class,
                () -> jdbc.update("update vendor_profiles set upi_id = 'asha@okaxis' where slug = ?", MARIGOLD));
        assertThat(refused).isNotNull();
        assertThat(refused.getMostSpecificCause().getMessage()).contains("ck_vendor_profiles_upi_not_demo");
        assertThat(jdbc.queryForObject("select upi_id from vendor_profiles where slug = ?", String.class, MARIGOLD))
                .isNull();
    }

    /** A new (not demo) vendor in Pune, approved directly in the database: this server has no admin approval yet. */
    private String registerApprovedVendor(String businessName) throws Exception {
        String email = uniqueEmail("upi");
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Asha Rao","email":"%s","password":"Passw0rd!",
                         "city":"Pune","businessName":"%s","vendorCategory":"DECORATORS"}
                        """.formatted(email, businessName)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        jdbc.update("""
                update vendor_profiles set verification_status = 'APPROVED', verified_at = now()
                where user_id = (select id from users where email = ?)""", email);
        approvedEmails.add(email);
        return bearer(JsonPath.read(body, "$.data.accessToken"));
    }

    private ResultActions updateProfile(String auth, String json) throws Exception {
        return mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
