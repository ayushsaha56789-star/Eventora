package com.eventora.availability;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import java.time.LocalDate;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/** The public busy-days calendar: only confirmed bookings and blocked days, nothing about customers. */
class AvailabilityIntegrationTest extends BookingTestSupport {

    /** The confirmed demo booking (see DemoBookingSeeder) is three weeks ahead. */
    private static final int DEMO_DAYS_AHEAD = 21;

    @Autowired
    private DataSource dataSource;

    private ResultActions availability(String slug, LocalDate from, LocalDate to) throws Exception {
        var call = get("/api/vendors/" + slug + "/availability");
        if (from != null) {
            call.param("from", from.toString());
        }
        if (to != null) {
            call.param("to", to.toString());
        }
        return mvc.perform(call);
    }

    private static String day(LocalDate date) {
        return "$.data.days[?(@.date == '" + date + "')]";
    }

    @Test
    void theCalendarIsPublicAndShowsConfirmedSlotsOnly() throws Exception {
        LocalDate demoDay = today().plusDays(DEMO_DAYS_AHEAD);
        availability(LUMEN, null, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.vendorSlug").value(LUMEN))
                .andExpect(jsonPath("$.data.from").value(today().toString()))
                .andExpect(jsonPath("$.data.to").value(today().plusDays(60).toString()))
                .andExpect(jsonPath(day(demoDay) + ".blocked").value(false))
                .andExpect(jsonPath(day(demoDay) + ".booked[0].startTime", hasSize(1)))
                .andExpect(jsonPath(day(demoDay) + ".booked[0].startTime").value(
                        org.hamcrest.Matchers.contains(startsWith("18:00"))))
                .andExpect(jsonPath(day(demoDay) + ".booked[0].endTime").value(
                        org.hamcrest.Matchers.contains(startsWith("22:00"))))
                .andExpect(jsonPath(day(demoDay) + ".booked[0].customer").isEmpty());

        // A request that is not confirmed does not make the day busy.
        String customer = customer();
        LocalDate date = nextDate();
        request(customer, createEvent(customer, date, 40), SUGARLOOM, null, "15:00", "16:00");
        availability(SUGARLOOM, date, date)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.days", hasSize(0)));
    }

    @Test
    void theRangeIsChecked() throws Exception {
        LocalDate from = nextDate();
        availability(LUMEN, from, from.minusDays(1))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.to").exists());
        availability(LUMEN, from, from.plusDays(93))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.to").exists());
        availability(LUMEN, from, from.plusDays(92)).andExpect(status().isOk());
        availability(LUMEN, null, null).andExpect(status().isOk());
        mvc.perform(get("/api/vendors/" + LUMEN + "/availability").param("from", "not-a-date"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void unknownAndUnapprovedVendorsHaveNoCalendar() throws Exception {
        availability("no-such-vendor", null, null).andExpect(status().isNotFound());
        availability(PETAL_PATH, null, null).andExpect(status().isNotFound());
    }

    @Test
    void aBlockedDayIsShownAndCannotBeBooked() throws Exception {
        LocalDate date = nextDate();
        // Vendors block days from their dashboard in Phase 5; until then, insert the row directly.
        new JdbcTemplate(dataSource).update("""
                insert into vendor_availability (vendor_profile_id, day, note)
                select id, ?, 'Test block' from vendor_profiles where slug = ?""", date, MARIGOLD);

        availability(MARIGOLD, date.minusDays(1), date.plusDays(1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.days", hasSize(1)))
                .andExpect(jsonPath("$.data.days[0].date").value(date.toString()))
                .andExpect(jsonPath("$.data.days[0].blocked").value(true))
                .andExpect(jsonPath("$.data.days[0].booked", hasSize(0)))
                .andExpect(jsonPath("$.data.days[0].note").doesNotExist());

        String customer = customer();
        requestCall(customer, createEvent(customer, date, 40), MARIGOLD,
                packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("VENDOR_UNAVAILABLE"));
    }
}
