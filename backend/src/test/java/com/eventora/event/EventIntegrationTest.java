package com.eventora.event;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** Customer events: who may use them, validation, privacy, and the rules that protect bookings. */
class EventIntegrationTest extends BookingTestSupport {

    private static String event(String title, String type, LocalDate date, String start, String end) {
        return """
                {"title":"%s","eventType":"%s","eventDate":"%s","startTime":%s,"endTime":%s,
                 "city":"Pune","guestCount":40,"totalBudget":50000}
                """.formatted(title, type, date, start == null ? "null" : "\"" + start + "\"",
                end == null ? "null" : "\"" + end + "\"");
    }

    private ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void onlyCustomersHaveEvents() throws Exception {
        mvc.perform(get("/api/events")).andExpect(status().isUnauthorized());
        getAs("/api/events", vendor(MARIGOLD_LOGIN)).andExpect(status().isForbidden());
        postJson("/api/events", vendor(MARIGOLD_LOGIN), event("Mine", "birthday", nextDate(), null, null))
                .andExpect(status().isForbidden());
    }

    @Test
    void anEventCanBeCreatedReadChangedAndDeleted() throws Exception {
        String customer = customer();
        LocalDate date = nextDate();
        String body = postJson("/api/events", customer, event("Rohan's party", "birthday", date, "18:00", "21:30"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.title").value("Rohan's party"))
                .andExpect(jsonPath("$.data.eventType.code").value("birthday"))
                .andExpect(jsonPath("$.data.eventDate").value(date.toString()))
                .andExpect(jsonPath("$.data.status").value("PLANNING"))
                .andExpect(jsonPath("$.data.myRole").value("OWNER"))
                .andExpect(jsonPath("$.data.demo").value(false))
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) com.jayway.jsonpath.JsonPath.read(body, "$.data.id")).longValue();

        getAs("/api/events/" + id + "/overview", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookingsByStatus.REQUESTED").value(0))
                .andExpect(jsonPath("$.data.openBookings").value(0))
                .andExpect(jsonPath("$.data.agreedTotal").value(0.0))
                .andExpect(jsonPath("$.data.paidTotal").value(0.0))
                .andExpect(jsonPath("$.data.budgetRemaining").value(50000.0))
                .andExpect(jsonPath("$.data.daysToGo").value((int) ChronoUnit.DAYS.between(today(), date)));

        // A custom event type needs its own name.
        putJson("/api/events/" + id, customer, event("Rohan's party", "custom", date, "18:00", "21:30"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.customCategoryName").exists());
        putJson("/api/events/" + id, customer, """
                {"title":"Rohan turns 30","eventType":"custom","customCategoryName":"Board-game night",
                 "eventDate":"%s","city":"Pune"}""".formatted(date))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Rohan turns 30"))
                .andExpect(jsonPath("$.data.customCategoryName").value("Board-game night"))
                .andExpect(jsonPath("$.data.startTime").doesNotExist())
                .andExpect(jsonPath("$.data.totalBudget").doesNotExist());
        getAs("/api/events/" + id + "/overview", customer)
                .andExpect(jsonPath("$.data.budgetRemaining").doesNotExist());
        getAs("/api/events", customer)
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].id").value(id));

        mvc.perform(delete("/api/events/" + id).header(HttpHeaders.AUTHORIZATION, customer))
                .andExpect(status().isOk());
        getAs("/api/events/" + id, customer).andExpect(status().isNotFound());
    }

    @Test
    void eventDetailsAreValidated() throws Exception {
        String customer = customer();
        postJson("/api/events", customer, event("Past", "birthday", today().minusDays(1), null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.eventDate").exists());
        postJson("/api/events", customer, event("Far", "birthday", today().plusYears(6), null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.eventDate").exists());
        postJson("/api/events", customer, event("Unknown", "moon-landing", nextDate(), null, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.eventType").exists());
        postJson("/api/events", customer, event("Backwards", "birthday", nextDate(), "20:00", "19:00"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.endTime").exists());
        postJson("/api/events", customer, event("End only", "birthday", nextDate(), null, "19:00"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.startTime").exists());
        postJson("/api/events", customer, """
                {"title":"","eventType":"birthday","eventDate":"%s","city":"","guestCount":0}""".formatted(nextDate()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").exists())
                .andExpect(jsonPath("$.error.fields.city").exists())
                .andExpect(jsonPath("$.error.fields.guestCount").exists());
    }

    @Test
    void eventsArePrivateToTheirOwner() throws Exception {
        String owner = customer();
        long id = createEvent(owner, nextDate(), 40);
        String other = customer();
        getAs("/api/events/" + id, other).andExpect(status().isNotFound());
        getAs("/api/events/" + id + "/overview", other).andExpect(status().isNotFound());
        putJson("/api/events/" + id, other, event("Taken", "birthday", nextDate(), null, null))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/events/" + id).header(HttpHeaders.AUTHORIZATION, other))
                .andExpect(status().isNotFound());
        getAs("/api/events", other).andExpect(jsonPath("$.data.length()").value(0));
    }

    @Test
    void anEventWithBookingsKeepsItsDateAndCannotBeDeleted() throws Exception {
        String customer = customer();
        LocalDate date = nextDate();
        long id = createEvent(customer, date, 40);
        long booking = request(customer, id, MARIGOLD, packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00");

        putJson("/api/events/" + id, customer, event("Moved", "birthday", date.plusDays(1), "17:00", "23:00"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_HAS_ACTIVE_BOOKINGS"));
        putJson("/api/events/" + id, customer, event("Later", "birthday", date, "18:00", "23:00"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_HAS_ACTIVE_BOOKINGS"));
        // Changes that keep the date and times are fine.
        putJson("/api/events/" + id, customer, event("Renamed party", "birthday", date, "17:00", "23:00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Renamed party"));
        getAs("/api/events/" + id + "/overview", customer)
                .andExpect(jsonPath("$.data.bookingsByStatus.REQUESTED").value(1))
                .andExpect(jsonPath("$.data.openBookings").value(1));

        mvc.perform(delete("/api/events/" + id).header(HttpHeaders.AUTHORIZATION, customer))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_HAS_BOOKINGS"));

        // Once the request is cancelled, the date can change, but the event is still kept.
        postJson("/api/bookings/" + booking + "/cancel", customer, """
                {"reason":"Changing the date"}""").andExpect(status().isOk());
        putJson("/api/events/" + id, customer, event("Moved", "birthday", date.plusDays(1), "17:00", "23:00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventDate").value(date.plusDays(1).toString()));
        mvc.perform(delete("/api/events/" + id).header(HttpHeaders.AUTHORIZATION, customer))
                .andExpect(jsonPath("$.error.code").value("EVENT_HAS_BOOKINGS"));
    }
}
