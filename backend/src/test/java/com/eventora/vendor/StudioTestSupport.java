package com.eventora.vendor;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.common.time.IndiaTime;
import com.jayway.jsonpath.JsonPath;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Helpers for vendor studio tests (Phase 5). Each test makes its own vendor, so the numbers it
 * checks (photos, ratings, earnings) start from nothing even though the database is shared.
 * After each test its vendors go back to pending, so they never show up in other tests' searches.
 */
public abstract class StudioTestSupport extends BookingTestSupport {

    /** Days before today for bookings moved into the past; each gets its own day, so slots never overlap. */
    private static final AtomicInteger PAST_DAY = new AtomicInteger(30);

    @Autowired
    protected DataSource dataSource;

    protected record NewVendor(String auth, String slug, long id) {
    }

    private final List<Long> approved = new ArrayList<>();

    protected JdbcTemplate jdbc() {
        return new JdbcTemplate(dataSource);
    }

    @AfterEach
    void hideTheTestVendors() {
        for (long id : approved) {
            jdbc().update("update vendor_profiles set verification_status = 'PENDING', verified_at = null where id = ?", id);
        }
    }

    /** Registers a vendor based in Pune and approves it, as an admin would. */
    protected NewVendor newVendor(String category) throws Exception {
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Studio Tester","email":"%s","password":"Passw0rd!",
                         "city":"Pune","businessName":"Studio Test %s","vendorCategory":"%s"}
                        """.formatted(uniqueEmail("studio"), UUID.randomUUID().toString().substring(0, 8), category)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String auth = bearer(JsonPath.read(body, "$.data.accessToken"));
        String slug = JsonPath.read(getAs("/api/vendors/me", auth).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(), "$.data.slug");
        long id = jdbc().queryForObject("select id from vendor_profiles where slug = ?", Long.class, slug);
        jdbc().update("update vendor_profiles set verification_status = 'APPROVED', verified_at = now() where id = ?",
                id);
        approved.add(id);
        return new NewVendor(auth, slug, id);
    }

    /** Registers a customer with this full name and returns the bearer header. */
    protected String customerNamed(String fullName) throws Exception {
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"%s","email":"%s","password":"Passw0rd!","city":"Pune"}
                        """.formatted(fullName, uniqueEmail("rev"))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return bearer(JsonPath.read(body, "$.data.accessToken"));
    }

    protected ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions putEmpty(String url, String auth) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    protected ResultActions deleteAs(String url, String auth) throws Exception {
        return mvc.perform(delete(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    protected static long id(ResultActions result) throws Exception {
        return ((Number) JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.data.id")).longValue();
    }

    /** Adds an active service and returns its id. */
    protected long addService(String vendorAuth, String title, String categoryCode) throws Exception {
        return id(postJson("/api/services", vendorAuth, """
                {"title":"%s","description":"Test service","categoryCode":"%s","active":true}
                """.formatted(title, categoryCode)).andExpect(status().isCreated()));
    }

    /** Adds an active package with a fixed price and returns its id. */
    protected long addPackage(String vendorAuth, long serviceId, String name, int price) throws Exception {
        return id(postJson("/api/packages", vendorAuth, packageJson(serviceId, name, price, true))
                .andExpect(status().isCreated()));
    }

    protected static String packageJson(long serviceId, String name, int price, boolean active) {
        return """
                {"serviceId":%d,"name":"%s","price":%d,"priceUnit":"FIXED","active":%s}
                """.formatted(serviceId, name, price, active);
    }

    /** A package request from a new event, accepted at the package price and confirmed. Returns the booking id. */
    protected long confirmedBooking(String customerAuth, NewVendor vendor, long packageId) throws Exception {
        long event = createEvent(customerAuth, nextDate(), 50);
        long id = request(customerAuth, event, vendor.slug(), packageId, null, null);
        postEmpty("/api/bookings/" + id + "/accept", vendor.auth()).andExpect(status().isOk());
        postEmpty("/api/bookings/" + id + "/confirm", vendor.auth()).andExpect(status().isOk());
        return id;
    }

    /** A confirmed booking moved to a day in the past and marked completed by the vendor. */
    protected long completedBooking(String customerAuth, NewVendor vendor, long packageId) throws Exception {
        long id = confirmedBooking(customerAuth, vendor, packageId);
        LocalDate day = today().minusDays(PAST_DAY.getAndIncrement());
        moveTo(id, IndiaTime.at(day, LocalTime.of(18, 0)));
        postEmpty("/api/bookings/" + id + "/complete", vendor.auth()).andExpect(status().isOk());
        return id;
    }

    /** Moves a booking to start at this instant and last three hours, straight in the database. */
    protected void moveTo(long bookingId, Instant start) {
        jdbc().update("update bookings set start_at = ?, end_at = ? where id = ?",
                Timestamp.from(start), Timestamp.from(start.plusSeconds(3 * 3600)), bookingId);
    }
}
