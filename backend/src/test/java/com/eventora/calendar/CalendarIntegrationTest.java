package com.eventora.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** The event's calendar file: what it holds and who can download it. */
class CalendarIntegrationTest extends BookingTestSupport {

    private static String day(LocalDate date) {
        return date.format(DateTimeFormatter.BASIC_ISO_DATE);
    }

    private String download(String auth, long event) throws Exception {
        return getAs("/api/events/" + event + "/calendar.ics", auth)
                .andExpect(status().isOk())
                .andExpect(content().contentType("text/calendar;charset=UTF-8"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"eventora-event-" + event + ".ics\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    @Test
    void theFileHoldsTheEventConfirmedBookingsAndDatedOpenTasks() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        LocalDate date = nextDate();
        long event = createEvent(customer, date, 50);

        long confirmed = request(customer, event, SAFFRON, packageId(SAFFRON, "Snacks & High Tea"), null, null);
        postEmpty("/api/bookings/" + confirmed + "/accept", saffron).andExpect(status().isOk());
        postEmpty("/api/bookings/" + confirmed + "/confirm", saffron).andExpect(status().isOk());
        long waiting = request(customer, event, MARIGOLD, packageId(MARIGOLD, "Birthday Balloon Setup"),
                "14:00", "17:00");

        String tasks = "/api/events/" + event + "/tasks";
        postJson(tasks, customer, "{\"title\":\"Order the cake\",\"note\":\"Eggless, 2 kg\",\"dueDate\":\"%s\"}"
                .formatted(date.minusDays(7))).andExpect(status().isCreated());
        postJson(tasks, customer, "{\"title\":\"Pick a theme\",\"done\":true,\"dueDate\":\"%s\"}"
                .formatted(date.minusDays(9))).andExpect(status().isCreated());
        postJson(tasks, customer, "{\"title\":\"Someday\"}").andExpect(status().isCreated());

        String ics = download(customer, event);

        // The event: 17:00 to 23:00 in India is 11:30 to 17:30 UTC.
        assertThat(ics)
                .startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")
                .endsWith("END:VCALENDAR\r\n")
                .contains("X-WR-CALNAME:Test party\r\n")
                .contains("UID:event-" + event + "@eventora\r\nDTSTAMP:")
                .contains("DTSTART:" + day(date) + "T113000Z\r\nDTEND:" + day(date) + "T173000Z\r\n"
                        + "SUMMARY:Test party\r\nDESCRIPTION:Planned with Eventora.\r\nLOCATION:Pune\r\n")
                // The confirmed booking takes the event's times.
                .contains("UID:booking-" + confirmed + "@eventora\r\n")
                .contains("DTSTART:" + day(date) + "T113000Z\r\nDTEND:" + day(date) + "T173000Z"
                        + "\r\nSUMMARY:Saffron Table Catering: Snacks & High Tea\r\n"
                        + "DESCRIPTION:Confirmed booking made on Eventora.\r\nLOCATION:Pune\r\nTRANSP:OPAQUE\r\n")
                .doesNotContain("booking-" + waiting + "@")
                // Only the open task with a date, as a reminder that does not block time.
                .contains("DTSTART;VALUE=DATE:" + day(date.minusDays(7)) + "\r\nDTEND;VALUE=DATE:"
                        + day(date.minusDays(6)) + "\r\nSUMMARY:To do: Order the cake\r\n"
                        + "DESCRIPTION:Eggless\\, 2 kg\r\nTRANSP:TRANSPARENT\r\n")
                .doesNotContain("Pick a theme")
                .doesNotContain("Someday");
        assertThat(ics.split("BEGIN:VEVENT", -1)).hasSize(4);
        assertThat(ics.split("\r\n"))
                .allSatisfy(line -> assertThat(
                        line.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75));
    }

    @Test
    void anEventWithoutTimesAndItsBookingsAreAllDay() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        LocalDate date = nextDate();
        String body = postJson("/api/events", customer, """
                {"title":"Mela, day one","eventType":"birthday","eventDate":"%s","city":"Pune","guestCount":50,
                 "venueAddress":"12 MG Road, Pune"}""".formatted(date))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long event = ((Number) com.jayway.jsonpath.JsonPath.read(body, "$.data.id")).longValue();
        long booking = request(customer, event, SAFFRON, packageId(SAFFRON, "Snacks & High Tea"), null, null);
        postEmpty("/api/bookings/" + booking + "/accept", saffron).andExpect(status().isOk());
        postEmpty("/api/bookings/" + booking + "/confirm", saffron).andExpect(status().isOk());

        String allDay = "DTSTART;VALUE=DATE:" + day(date) + "\r\nDTEND;VALUE=DATE:" + day(date.plusDays(1)) + "\r\n";
        assertThat(download(customer, event))
                .contains("X-WR-CALNAME:Mela\\, day one\r\n")
                .contains("UID:event-" + event + "@eventora\r\nDTSTAMP:")
                .contains(allDay + "SUMMARY:Mela\\, day one\r\n")
                .contains("UID:booking-" + booking + "@eventora\r\n")
                .contains(allDay + "SUMMARY:Saffron Table Catering: Snacks & High Tea\r\n")
                .contains("LOCATION:12 MG Road\\, Pune\r\n")
                .doesNotContain("Pune\\, Pune");
    }

    @Test
    void aHindiUsersFileIsInHindi() throws Exception {
        String customer = customer();
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, customer)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"preferredLanguage\":\"hi\"}"))
                .andExpect(status().isOk());
        LocalDate date = nextDate();
        long event = createEvent(customer, date, 50);
        postJson("/api/events/" + event + "/tasks", customer, "{\"title\":\"Cake\",\"dueDate\":\"%s\"}"
                .formatted(date.minusDays(2))).andExpect(status().isCreated());

        assertThat(download(customer, event))
                .contains("SUMMARY:करना है: Cake\r\n")
                .contains("DESCRIPTION:Eventora पर प्लान किया गया।\r\n");
    }

    @Test
    void onlyTheEventsMembersCanDownloadIt() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);
        String url = "/api/events/" + event + "/calendar.ics";

        getAs(url, customer()).andExpect(status().isNotFound())
                .andExpect(content().string(not(containsString("BEGIN:VCALENDAR"))));
        getAs(url, vendor(SAFFRON_LOGIN)).andExpect(status().isForbidden());
        mvc.perform(get(url)).andExpect(status().isUnauthorized());
        getAs(url, owner).andExpect(status().isOk())
                .andExpect(content().string(startsWith("BEGIN:VCALENDAR")));
    }
}
