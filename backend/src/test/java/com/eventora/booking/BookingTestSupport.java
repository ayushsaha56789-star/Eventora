package com.eventora.booking;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.time.IndiaTime;
import com.eventora.support.IntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Helpers for booking tests. The database is shared by every test class, so each test asks
 * {@link #nextDate()} for a day no other test uses, and vendor time slots never collide.
 */
public abstract class BookingTestSupport extends IntegrationTest {

    // Approved demo vendors and the demo logins that own them (see DemoDataSeeder).
    protected static final String MARIGOLD = "marigold-moments-decor-pune";
    protected static final String MARIGOLD_LOGIN = "vendor@eventora.test";
    protected static final String SAFFRON = "saffron-table-catering-mumbai";
    protected static final String SAFFRON_LOGIN = "vendor2@eventora.test";
    protected static final String LUMEN = "lumen-lane-studios-bengaluru";
    protected static final String LUMEN_LOGIN = "vendor3@eventora.test";
    protected static final String BANYAN = "the-banyan-courtyard-jaipur";
    protected static final String BANYAN_LOGIN = "vendor4@eventora.test";
    protected static final String BEAT_BAZAAR_LOGIN = "vendor5@eventora.test";
    protected static final String SUGARLOOM = "sugarloom-bakehouse-pune";
    protected static final String SUGARLOOM_LOGIN = "vendor7@eventora.test";
    /** Not approved, so it cannot be booked. */
    protected static final String PETAL_PATH = "petal-path-florals-kolkata";

    /** Days from today; starts well clear of the demo event (21 days ahead). */
    private static final AtomicInteger NEXT_DAY = new AtomicInteger(40);

    protected static LocalDate today() {
        return IndiaTime.today(Clock.systemUTC());
    }

    /** A future date no other test in this JVM has been given. */
    protected static LocalDate nextDate() {
        return today().plusDays(NEXT_DAY.getAndIncrement());
    }

    protected String customer() throws Exception {
        return bearer(registerCustomer(uniqueEmail("book")));
    }

    protected String vendor(String login) throws Exception {
        return bearer(loginDemo(login));
    }

    protected ResultActions postJson(String url, String auth, String json) throws Exception {
        return mvc.perform(post(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions postEmpty(String url, String auth) throws Exception {
        return mvc.perform(post(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    protected ResultActions getAs(String url, String auth) throws Exception {
        return mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    /** Creates a birthday event in Pune from 17:00 to 23:00 and returns its id. */
    protected long createEvent(String auth, LocalDate date, int guests) throws Exception {
        String body = postJson("/api/events", auth, """
                {"title":"Test party","eventType":"birthday","eventDate":"%s","startTime":"17:00",
                 "endTime":"23:00","city":"Pune","guestCount":%d,"totalBudget":100000}
                """.formatted(date, guests))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.data.id")).longValue();
    }

    /** The id of an active package, looked up by name on the public vendor profile. */
    protected long packageId(String vendorSlug, String packageName) throws Exception {
        String body = mvc.perform(get("/api/vendors/" + vendorSlug)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<Number> ids = JsonPath.read(body, "$.data.services[*].packages[?(@.name == '" + packageName + "')].id");
        return ids.getFirst().longValue();
    }

    /** Sends a booking request and returns the booking id. {@code packageId} and times may be null. */
    protected long request(String auth, long eventId, String vendorSlug, Long packageId, String start, String end)
            throws Exception {
        String body = requestCall(auth, eventId, vendorSlug, packageId, start, end)
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.data.booking.id")).longValue();
    }

    protected ResultActions requestCall(String auth, long eventId, String vendorSlug, Long packageId, String start, String end)
            throws Exception {
        return postJson("/api/bookings", auth, """
                {"eventId":%d,"vendorSlug":"%s","packageId":%s,"startTime":%s,"endTime":%s}
                """.formatted(eventId, vendorSlug, packageId, quoted(start), quoted(end)));
    }

    /** Sends a quotation and returns its id. */
    protected long quote(String vendorAuth, long bookingId, String amount, String advance) throws Exception {
        String body = postJson("/api/bookings/" + bookingId + "/quotations", vendorAuth, """
                {"amount":%s,"advanceAmount":%s,"validUntil":"%s","terms":"Test terms"}
                """.formatted(amount, advance, today().plusDays(7)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.data.quotations[0].id")).longValue();
    }

    /** Records a payment and returns the id of the newest payment on the booking. */
    protected long pay(String auth, long bookingId, String amount, String kind) throws Exception {
        String body = postJson("/api/bookings/" + bookingId + "/payments", auth, """
                {"amount":%s,"kind":"%s","method":"UPI","reference":"T-1"}
                """.formatted(amount, kind))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        List<Number> ids = JsonPath.read(body, "$.data.payments[*].id");
        return ids.getLast().longValue();
    }

    private static String quoted(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }
}
