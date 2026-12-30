package com.eventora.guest;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.event.EventRepository;
import com.eventora.event.EventStatus;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** A guest's private RSVP link: what it shows, replies, when replies close and the request limit. */
class RsvpIntegrationTest extends BookingTestSupport {

    private static final AtomicInteger NEXT_ADDRESS = new AtomicInteger(1);

    @Autowired
    private EventRepository events;

    /** Each test calls from its own address, so the shared per-address limit can't leak between tests. */
    private final String address = "198.51.100." + NEXT_ADDRESS.getAndIncrement();

    private ResultActions view(String token) throws Exception {
        return mvc.perform(get("/api/rsvp/" + token).with(r -> {
            r.setRemoteAddr(address);
            return r;
        }));
    }

    private ResultActions reply(String token, String json) throws Exception {
        return mvc.perform(post("/api/rsvp/" + token).contentType(MediaType.APPLICATION_JSON).content(json)
                .with(r -> {
                    r.setRemoteAddr(address);
                    return r;
                }));
    }

    private ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private static String read(ResultActions result, String path) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8), path)
                .toString();
    }

    /** Adds a guest and returns their RSVP token. */
    private String invite(String host, long event, String json) throws Exception {
        return read(postJson("/api/events/" + event + "/guests", host, json).andExpect(status().isCreated()),
                "$.data.rsvpToken");
    }

    private void close(long event, EventStatus status, LocalDate date) {
        var e = events.findById(event).orElseThrow();
        e.setStatus(status);
        e.setEventDate(date);
        events.save(e);
    }

    @Test
    void aGuestSeesTheInvitationAndReplies() throws Exception {
        String host = customer();
        LocalDate date = nextDate();
        long event = createEvent(host, date, 50);
        putJson("/api/events/" + event + "/invitation", host, """
                {"title":"Riya turns 7!","templateCode":"floral","hostNames":"Neha & Arjun",
                 "message":"Cake and games.","venueText":"Club House, Baner","rsvpDeadline":"%s"}""".formatted(date))
                .andExpect(status().isOk());
        String token = invite(host, event, "{\"name\":\"Mehta family\",\"phone\":\"9876543210\",\"partySize\":3}");
        invite(host, event, "{\"name\":\"Someone else\"}");

        view(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.guestName").value("Mehta family"))
                .andExpect(jsonPath("$.data.partySize").value(3))
                .andExpect(jsonPath("$.data.response").value("PENDING"))
                .andExpect(jsonPath("$.data.open").value(true))
                .andExpect(jsonPath("$.data.closedReason").value(nullValue()))
                .andExpect(jsonPath("$.data.invitation.title").value("Riya turns 7!"))
                .andExpect(jsonPath("$.data.invitation.templateCode").value("floral"))
                .andExpect(jsonPath("$.data.invitation.hostNames").value("Neha & Arjun"))
                .andExpect(jsonPath("$.data.invitation.venueText").value("Club House, Baner"))
                .andExpect(jsonPath("$.data.event.eventType").value("Birthday"))
                .andExpect(jsonPath("$.data.event.date").value(date.toString()))
                .andExpect(jsonPath("$.data.event.startTime").value("17:00:00"))
                .andExpect(jsonPath("$.data.event.city").value("Pune"))
                .andExpect(jsonPath("$.data.event.demo").value(false))
                // Nothing that identifies records or reaches the host's plans.
                .andExpect(jsonPath("$.data.id").doesNotExist())
                .andExpect(jsonPath("$.data.event.id").doesNotExist())
                .andExpect(jsonPath("$.data.phone").doesNotExist())
                .andExpect(content().string(not(containsString("Someone else"))))
                .andExpect(content().string(not(containsString("totalBudget"))));

        reply(token, "{\"response\":\"ATTENDING\",\"attendeeCount\":2,\"dietary\":\"VEG\",\"note\":\" See you! \"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Thank you! Your host knows you are coming."))
                .andExpect(jsonPath("$.data.response").value("ATTENDING"))
                .andExpect(jsonPath("$.data.attendeeCount").value(2))
                .andExpect(jsonPath("$.data.dietary").value("VEG"))
                .andExpect(jsonPath("$.data.note").value("See you!"));
        getAs("/api/events/" + event + "/guests/summary", host)
                .andExpect(jsonPath("$.data.attending").value(1))
                .andExpect(jsonPath("$.data.expectedPeople").value(2))
                .andExpect(jsonPath("$.data.dietary.VEG").value(2));

        // The guest may change their mind; without a count the whole party is coming.
        reply(token, "{\"response\":\"ATTENDING\"}").andExpect(jsonPath("$.data.attendeeCount").value(3));
        reply(token, "{\"response\":\"DECLINED\",\"dietary\":\"VEG\"}")
                .andExpect(jsonPath("$.message").value("Thank you for letting your host know."))
                .andExpect(jsonPath("$.data.attendeeCount").value(nullValue()))
                .andExpect(jsonPath("$.data.dietary").value(nullValue()));
        view(token).andExpect(jsonPath("$.data.response").value("DECLINED"));

        // One unread notification for the host, however many replies arrive.
        getAs("/api/notifications", host)
                .andExpect(jsonPath("$.data.items[?(@.type == 'RSVP_RECEIVED')]", hasSize(1)))
                .andExpect(jsonPath("$.data.items[0].link").value("/app/events/" + event + "/guests"))
                .andExpect(jsonPath("$.data.items[0].bookingId").value(nullValue()));
        postEmpty("/api/notifications/read-all", host).andExpect(status().isOk());
        reply(token, "{\"response\":\"ATTENDING\"}").andExpect(status().isOk());
        getAs("/api/notifications", host)
                .andExpect(jsonPath("$.data.items[?(@.type == 'RSVP_RECEIVED')]", hasSize(2)));
    }

    @Test
    void wrongRepliesAndWrongLinksAreRefused() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String token = invite(host, event, "{\"name\":\"Ravi\",\"partySize\":3}");

        reply(token, "{\"response\":\"PENDING\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.response").value("Choose whether you will come."));
        reply(token, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.response").isString());
        reply(token, "{\"response\":\"ATTENDING\",\"attendeeCount\":4}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.attendeeCount").value("This invitation is for up to 3 people."));
        reply(token, "{\"response\":\"ATTENDING\",\"attendeeCount\":0}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.attendeeCount").isString());
        reply(token, "{\"response\":\"ATTENDING\",\"note\":\"" + "x".repeat(501) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").isString());
        view(token).andExpect(jsonPath("$.data.response").value("PENDING"));

        view("short").andExpect(status().isNotFound());
        view("A".repeat(43)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message").value("This invitation link was not found."));
        reply("A".repeat(43), "{\"response\":\"DECLINED\"}").andExpect(status().isNotFound());

        long guest = Long.parseLong(read(getAs("/api/events/" + event + "/guests", host), "$.data.guests[0].id"));
        String fresh = read(postEmpty("/api/events/" + event + "/guests/" + guest + "/new-link", host)
                .andExpect(status().isOk()), "$.data.rsvpToken");
        view(token).andExpect(status().isNotFound());
        view(fresh).andExpect(status().isOk()).andExpect(jsonPath("$.data.guestName").value("Ravi"));
    }

    @Test
    void dietaryChoicesAreDroppedWhenTheHostDoesNotAsk() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        putJson("/api/events/" + event + "/invitation", host, "{\"title\":\"Party\",\"collectDietary\":false}")
                .andExpect(status().isOk());
        String token = invite(host, event, "{\"name\":\"Ravi\"}");

        view(token).andExpect(jsonPath("$.data.invitation.collectDietary").value(false));
        reply(token, "{\"response\":\"ATTENDING\",\"dietary\":\"VEGAN\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dietary").value(nullValue()));
    }

    @Test
    void repliesCloseAfterTheDeadlineOrWhenTheEventEnds() throws Exception {
        String host = customer();
        LocalDate date = nextDate();
        long event = createEvent(host, date, 50);
        String token = invite(host, event, "{\"name\":\"Ravi\"}");
        String invitation = "/api/events/" + event + "/invitation";

        putJson(invitation, host, "{\"title\":\"Party\",\"rsvpDeadline\":\"" + today() + "\"}").andExpect(status().isOk());
        view(token).andExpect(jsonPath("$.data.open").value(true));
        putJson(invitation, host, "{\"title\":\"Party\",\"rsvpDeadline\":\"" + today().minusDays(1) + "\"}")
                .andExpect(status().isOk());
        view(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.open").value(false))
                .andExpect(jsonPath("$.data.closedReason").value("DEADLINE_PASSED"));
        reply(token, "{\"response\":\"ATTENDING\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("RSVP_CLOSED"))
                .andExpect(jsonPath("$.error.message").value("The date to reply has passed. Please contact your host directly."));
        // The host can still record a reply they got by phone.
        long guest = Long.parseLong(read(getAs("/api/events/" + event + "/guests", host), "$.data.guests[0].id"));
        putJson("/api/events/" + event + "/guests/" + guest + "/rsvp", host, "{\"response\":\"ATTENDING\"}")
                .andExpect(status().isOk());

        putJson(invitation, host, "{\"title\":\"Party\"}").andExpect(status().isOk());
        close(event, EventStatus.PLANNING, today().minusDays(1));
        view(token).andExpect(jsonPath("$.data.closedReason").value("EVENT_PAST"));
        close(event, EventStatus.COMPLETED, today().minusDays(1));
        view(token).andExpect(jsonPath("$.data.closedReason").value("EVENT_COMPLETED"));
        close(event, EventStatus.CANCELLED, date);
        view(token).andExpect(jsonPath("$.data.closedReason").value("EVENT_CANCELLED"));
        reply(token, "{\"response\":\"DECLINED\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message").value("This event has been cancelled, so replies are closed."));
        view(token).andExpect(jsonPath("$.data.response").value("ATTENDING"));
    }

    @Test
    void theGuestCanDownloadTheEventForTheirCalendar() throws Exception {
        String host = customer();
        LocalDate date = nextDate();
        long event = createEvent(host, date, 50);
        String token = invite(host, event, "{\"name\":\"Ravi\"}");
        String url = "/api/rsvp/" + token + "/calendar.ics";

        String before = mvc.perform(get(url).with(r -> {
                    r.setRemoteAddr(address);
                    return r;
                }))
                .andExpect(status().isOk())
                .andExpect(content().contentType("text/calendar;charset=UTF-8"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"invitation.ics\""))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        org.assertj.core.api.Assertions.assertThat(before)
                .contains("SUMMARY:Test party", "LOCATION:Pune", "UID:" + RsvpTokens.calendarUid(token))
                .doesNotContain("booking-", "task-", "event-" + event, token);

        putJson("/api/events/" + event + "/invitation", host, """
                {"title":"Riya turns 7!","hostNames":"Neha","dressCode":"Pastels","venueText":"Club House, Baner"}""")
                .andExpect(status().isOk());
        String hindi = mvc.perform(get(url).param("lang", "hi").with(r -> {
                    r.setRemoteAddr(address);
                    return r;
                }))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        // Long lines are folded at 75 octets (CRLF and a space); unfold before looking for text.
        org.assertj.core.api.Assertions.assertThat(hindi.replace("\r\n ", ""))
                .contains("SUMMARY:Riya turns 7!", "मेज़बान: Neha", "ड्रेस कोड: Pastels", "LOCATION:Club House\\, Baner");
        mvc.perform(get("/api/rsvp/" + "B".repeat(43) + "/calendar.ics")).andExpect(status().isNotFound());
    }

    @Test
    void tooManyRequestsFromOneAddressAreRefused() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String token = invite(host, event, "{\"name\":\"Ravi\"}");

        for (int i = 0; i < 10; i++) {
            reply(token, "{\"response\":\"DECLINED\"}").andExpect(status().isOk());
        }
        reply(token, "{\"response\":\"DECLINED\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, matchesPattern("[1-9][0-9]{0,2}")))
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));

        for (int i = 0; i < 40; i++) {
            view("C".repeat(43)).andExpect(status().isNotFound());
        }
        view(token).andExpect(status().isTooManyRequests());
        // Another address is counted separately.
        mvc.perform(get("/api/rsvp/" + token).with(r -> {
            r.setRemoteAddr("203.0.113.9");
            return r;
        })).andExpect(status().isOk());
    }
}
