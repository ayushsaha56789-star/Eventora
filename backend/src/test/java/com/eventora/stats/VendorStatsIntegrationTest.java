package com.eventora.stats;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.vendor.StudioTestSupport;
import java.sql.Timestamp;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/**
 * The vendor's earnings page, checked against sums worked out by hand. Bookings and payments are
 * moved to fixed dates in the database, so the year and the India-time month edges are known.
 */
class VendorStatsIntegrationTest extends StudioTestSupport {

    @Test
    void addsUpAYearFromTheStoredBookingsAndPayments() throws Exception {
        NewVendor vendor = newVendor("caterers");
        long service = addService(vendor.auth(), "Catering", "caterers");
        long small = addPackage(vendor.auth(), service, "Snacks", 20000);
        long large = addPackage(vendor.auth(), service, "Dinner", 30000);
        long tiny = addPackage(vendor.auth(), service, "Tea", 10000);
        String customer = customer();

        // b1: confirmed, 20,000 agreed; the customer paid 5,000 (confirmed), the vendor recorded 3,000, then refunded 1,000.
        long b1 = confirmedBooking(customer, vendor, small);
        long advance = pay(customer, b1, "5000", "ADVANCE");
        postEmpty("/api/payments/" + advance + "/confirm", vendor.auth()).andExpect(status().isOk());
        long instalment = pay(vendor.auth(), b1, "3000", "INSTALMENT");
        postJson("/api/payments/" + advance + "/refund", vendor.auth(), """
                {"amount":1000,"method":"UPI","reference":"R-1"}""").andExpect(status().isCreated());
        long refund = jdbc().queryForObject(
                "select id from payments where booking_id = ? and kind = 'REFUND'", Long.class, b1);
        // b2: completed, 30,000 agreed, nothing paid yet.
        long b2 = confirmedBooking(customer, vendor, large);
        // b3: declined. b4: still waiting for an answer.
        long b3 = request(customer, createEvent(customer, nextDate(), 40), vendor.slug(), small, null, null);
        postJson("/api/bookings/" + b3 + "/reject", vendor.auth(), """
                {"reason":"Fully booked that week"}""").andExpect(status().isOk());
        long b4 = request(customer, createEvent(customer, nextDate(), 40), vendor.slug(), small, null, null);
        // b5: the year before, on its last evening; 2,000 of it was confirmed just after midnight in India.
        long b5 = confirmedBooking(customer, vendor, tiny);
        long late = pay(vendor.auth(), b5, "2000", "INSTALMENT");

        moveTo(b1, Instant.parse("2024-02-20T12:30:00Z"));
        moveTo(b2, Instant.parse("2024-03-25T12:30:00Z"));
        moveTo(b3, Instant.parse("2024-04-01T12:30:00Z"));
        moveTo(b4, Instant.parse("2024-04-10T12:30:00Z"));
        moveTo(b5, Instant.parse("2023-12-31T14:00:00Z")); // 19:30 on 31 December in India
        created(b1, "2024-01-15T06:00:00Z");
        created(b2, "2024-01-16T06:00:00Z");
        created(b3, "2024-01-17T06:00:00Z");
        created(b4, "2024-01-18T06:00:00Z");
        created(b5, "2023-12-01T06:00:00Z");
        confirmedAt(advance, "2024-02-10T06:00:00Z");
        confirmedAt(instalment, "2024-03-05T06:00:00Z");
        confirmedAt(refund, "2024-03-15T06:00:00Z");
        confirmedAt(late, "2023-12-31T19:00:00Z"); // 00:30 on 1 January 2024 in India
        postEmpty("/api/bookings/" + b2 + "/complete", vendor.auth()).andExpect(status().isOk());

        // Booked: 20,000 + 30,000. Received: 2,000 + 5,000 + 3,000 - 1,000. Due: (20,000 - 7,000) + 30,000.
        getAs("/api/vendors/me/stats?year=2024", vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.year").value(2024))
                .andExpect(jsonPath("$.data.totals.bookedValue").value(50000.0))
                .andExpect(jsonPath("$.data.totals.received").value(9000.0))
                .andExpect(jsonPath("$.data.totals.outstanding").value(43000.0))
                .andExpect(jsonPath("$.data.totals.refunded").value(1000.0))
                .andExpect(jsonPath("$.data.months.length()").value(12))
                .andExpect(jsonPath("$.data.months[0].month").value("2024-01"))
                .andExpect(jsonPath("$.data.months[0].bookedValue").value(0.0))
                .andExpect(jsonPath("$.data.months[0].received").value(2000.0))
                .andExpect(jsonPath("$.data.months[1].bookedValue").value(20000.0))
                .andExpect(jsonPath("$.data.months[1].received").value(5000.0))
                .andExpect(jsonPath("$.data.months[2].bookedValue").value(30000.0))
                .andExpect(jsonPath("$.data.months[2].received").value(2000.0))
                .andExpect(jsonPath("$.data.months[11].received").value(0.0))
                .andExpect(jsonPath("$.data.pipeline.requested").value(1))
                .andExpect(jsonPath("$.data.pipeline.quoted").value(0))
                .andExpect(jsonPath("$.data.pipeline.accepted").value(0))
                .andExpect(jsonPath("$.data.pipeline.confirmed").value(1))
                .andExpect(jsonPath("$.data.pipeline.completed").value(1))
                .andExpect(jsonPath("$.data.pipeline.cancelled").value(0))
                .andExpect(jsonPath("$.data.pipeline.rejected").value(1))
                // Two of the three answered requests were won.
                .andExpect(jsonPath("$.data.conversionRate").value(0.6667))
                .andExpect(jsonPath("$.data.averageBookingValue").value(25000.0))
                .andExpect(jsonPath("$.data.rating.average").doesNotExist())
                .andExpect(jsonPath("$.data.rating.count").value(0))
                .andExpect(jsonPath("$.data.demo").value(false));

        getAs("/api/vendors/me/stats?year=2023", vendor.auth())
                .andExpect(jsonPath("$.data.totals.bookedValue").value(10000.0))
                .andExpect(jsonPath("$.data.totals.received").value(0.0))
                .andExpect(jsonPath("$.data.totals.outstanding").value(8000.0))
                .andExpect(jsonPath("$.data.months[11].bookedValue").value(10000.0))
                .andExpect(jsonPath("$.data.pipeline.confirmed").value(1))
                .andExpect(jsonPath("$.data.conversionRate").value(1.0));

        // A year with nothing in it has no rate and no average, rather than zeros that look like results.
        getAs("/api/vendors/me/stats?year=2022", vendor.auth())
                .andExpect(jsonPath("$.data.totals.bookedValue").value(0.0))
                .andExpect(jsonPath("$.data.conversionRate").doesNotExist())
                .andExpect(jsonPath("$.data.averageBookingValue").doesNotExist());
    }

    @Test
    void refusesOddYearsAndOtherRoles() throws Exception {
        NewVendor vendor = newVendor("bakers");
        getAs("/api/vendors/me/stats?year=1999", vendor.auth())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.year").isString());
        getAs("/api/vendors/me/stats", vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.year").value(today().getYear()));
        getAs("/api/vendors/me/stats", customer()).andExpect(status().isForbidden());
    }

    private void created(long bookingId, String at) {
        jdbc().update("update bookings set created_at = ? where id = ?", Timestamp.from(Instant.parse(at)), bookingId);
    }

    private void confirmedAt(long paymentId, String at) {
        jdbc().update("update payments set confirmed_at = ? where id = ?", Timestamp.from(Instant.parse(at)), paymentId);
    }
}
