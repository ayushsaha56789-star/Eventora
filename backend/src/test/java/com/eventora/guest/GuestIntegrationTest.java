package com.eventora.guest;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.event.EventRepository;
import com.eventora.event.EventStatus;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** The host's guest list: guests, private links, recorded replies, the invitation and who may change them. */
class GuestIntegrationTest extends BookingTestSupport {

    @Autowired
    private EventRepository events;

    private ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions deleteAs(String url, String auth) throws Exception {
        return mvc.perform(delete(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    private static String read(ResultActions result, String path) throws Exception {
        Object value = JsonPath.read(result.andReturn().getResponse().getContentAsString(), path);
        return value == null ? null : value.toString();
    }

    private long addGuest(String auth, long event, String json) throws Exception {
        return Long.parseLong(read(postJson("/api/events/" + event + "/guests", auth, json)
                .andExpect(status().isCreated()), "$.data.id"));
    }

    @Test
    void guestsAreAddedListedChangedAndRemoved() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String url = "/api/events/" + event + "/guests";

        String token = read(postJson(url, host, """
                {"name":"  zoya  ","phone":"98765 43210","email":"zoya@example.com"}""")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Guest added."))
                .andExpect(jsonPath("$.data.name").value("zoya"))
                .andExpect(jsonPath("$.data.phone").value("919876543210"))
                .andExpect(jsonPath("$.data.partySize").value(1))
                .andExpect(jsonPath("$.data.response").value("PENDING"))
                .andExpect(jsonPath("$.data.attendeeCount").value(nullValue()))
                .andExpect(jsonPath("$.data.invitedAt").value(nullValue())), "$.data.rsvpToken");
        org.assertj.core.api.Assertions.assertThat(RsvpTokens.wellFormed(token)).isTrue();
        long family = addGuest(host, event, """
                {"name":"Aarav family","phone":"+44 20 7946 0958","groupLabel":"Cousins","partySize":4}""");

        getAs(url, host)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventId").value(event))
                .andExpect(jsonPath("$.data.canEdit").value(true))
                .andExpect(jsonPath("$.data.guests[*].name", contains("Aarav family", "zoya")))
                .andExpect(jsonPath("$.data.guests[0].phone").value("442079460958"))
                .andExpect(jsonPath("$.data.guests[0].rsvpToken").value(notNullValue()))
                .andExpect(jsonPath("$.data.summary.parties").value(2))
                .andExpect(jsonPath("$.data.summary.invitedPeople").value(5))
                .andExpect(jsonPath("$.data.summary.awaitingPeople").value(5))
                .andExpect(jsonPath("$.data.summary.pending").value(2))
                .andExpect(jsonPath("$.data.summary.dietary.VEG").value(0));

        String guest = url + "/" + family;
        putJson(guest, host, "{\"name\":\"Aarav's family\",\"partySize\":5}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("Aarav's family"))
                .andExpect(jsonPath("$.data.partySize").value(5))
                .andExpect(jsonPath("$.data.phone").value(nullValue()))
                .andExpect(jsonPath("$.data.groupLabel").value(nullValue()));

        String sentAt = read(putJson(guest + "/invited", host, "{\"invited\":true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.invitedAt").value(notNullValue())), "$.data.invitedAt");
        putJson(guest + "/invited", host, "{\"invited\":true}")
                .andExpect(jsonPath("$.data.invitedAt").value(sentAt));
        getAs(url + "/summary", host)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.invitedParties").value(1));
        putJson(guest + "/invited", host, "{\"invited\":false}")
                .andExpect(jsonPath("$.data.invitedAt").value(nullValue()));
        putJson(guest + "/invited", host, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.invited").isString());

        String old = read(getAs(url, host), "$.data.guests[0].rsvpToken");
        postEmpty(guest + "/new-link", host)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.rsvpToken", not(old)));

        deleteAs(guest, host).andExpect(status().isOk()).andExpect(jsonPath("$.message").value("Guest removed."));
        putJson(guest, host, "{\"name\":\"Again\"}").andExpect(status().isNotFound());
        getAs(url, host).andExpect(jsonPath("$.data.guests", hasSize(1)));
    }

    @Test
    void manyGuestsAreAddedTogetherOrNotAtAll() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String url = "/api/events/" + event + "/guests";

        postJson(url + "/bulk", host, """
                {"guests":[{"name":"Asha"},{"name":"Bina","phone":"12345"},{"name":"Chetan","partySize":2}]}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['guests[1].phone']").value(Phones.INVALID));
        postJson(url + "/bulk", host, """
                {"guests":[{"name":"Asha"},{"name":" "}]}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['guests[1].name']").isString());
        postJson(url + "/bulk", host, "{\"guests\":[]}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.guests").isString());
        getAs(url, host).andExpect(jsonPath("$.data.guests", hasSize(0)));

        postJson(url + "/bulk", host, """
                {"guests":[{"name":"Chetan","partySize":2},{"name":"asha","phone":"9876543210"},{"name":"Bina"}]}""")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Guests added: 3."))
                .andExpect(jsonPath("$.data.guests[*].name", contains("asha", "Bina", "Chetan")))
                .andExpect(jsonPath("$.data.summary.invitedPeople").value(4));
    }

    @Test
    void theHostRecordsRepliesForGuests() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String url = "/api/events/" + event + "/guests";
        long family = addGuest(host, event, "{\"name\":\"Mehta family\",\"partySize\":4}");
        long friend = addGuest(host, event, "{\"name\":\"Ravi\"}");
        long aunt = addGuest(host, event, "{\"name\":\"Aunt Lata\",\"partySize\":2}");

        putJson(url + "/" + family + "/rsvp", host, "{\"response\":\"ATTENDING\",\"dietary\":\"JAIN\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Reply saved."))
                .andExpect(jsonPath("$.data.attendeeCount").value(4))
                .andExpect(jsonPath("$.data.respondedAt").value(notNullValue()));
        putJson(url + "/" + family + "/rsvp", host, "{\"response\":\"ATTENDING\",\"attendeeCount\":3,\"dietary\":\"JAIN\"}")
                .andExpect(jsonPath("$.data.attendeeCount").value(3));
        putJson(url + "/" + family + "/rsvp", host, "{\"response\":\"ATTENDING\",\"attendeeCount\":5}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.attendeeCount").value("This invitation is for up to 4 people."));
        putJson(url + "/" + friend + "/rsvp", host, "{\"response\":\"ATTENDING\",\"attendeeCount\":2}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.attendeeCount").value("This invitation is for 1 person."));
        putJson(url + "/" + friend + "/rsvp", host,
                "{\"response\":\"DECLINED\",\"attendeeCount\":1,\"dietary\":\"VEG\",\"note\":\"Travelling\"}")
                .andExpect(jsonPath("$.data.response").value("DECLINED"))
                .andExpect(jsonPath("$.data.attendeeCount").value(nullValue()))
                .andExpect(jsonPath("$.data.dietary").value(nullValue()))
                .andExpect(jsonPath("$.data.rsvpNote").value("Travelling"));
        putJson(url + "/" + family + "/rsvp", host, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.response").isString());

        getAs(url + "/summary", host)
                .andExpect(jsonPath("$.data.parties").value(3))
                .andExpect(jsonPath("$.data.attending").value(1))
                .andExpect(jsonPath("$.data.declined").value(1))
                .andExpect(jsonPath("$.data.pending").value(1))
                .andExpect(jsonPath("$.data.invitedPeople").value(7))
                .andExpect(jsonPath("$.data.expectedPeople").value(3))
                .andExpect(jsonPath("$.data.awaitingPeople").value(2))
                .andExpect(jsonPath("$.data.dietary.JAIN").value(3));

        putJson(url + "/" + family, host, "{\"name\":\"Mehta family\",\"partySize\":2}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.partySize").isString());
        putJson(url + "/" + family, host, "{\"name\":\"Mehta family\",\"partySize\":3}")
                .andExpect(status().isOk());

        putJson(url + "/" + family + "/rsvp", host, "{\"response\":\"PENDING\",\"note\":\"ignored\"}")
                .andExpect(jsonPath("$.data.response").value("PENDING"))
                .andExpect(jsonPath("$.data.attendeeCount").value(nullValue()))
                .andExpect(jsonPath("$.data.rsvpNote").value(nullValue()))
                .andExpect(jsonPath("$.data.respondedAt").value(nullValue()));
        getAs(url + "/summary", host)
                .andExpect(jsonPath("$.data.expectedPeople").value(0))
                .andExpect(jsonPath("$.data.dietary.JAIN").value(0));
        putJson(url + "/" + aunt + "/rsvp", host, "{\"response\":\"MAYBE\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("MALFORMED_REQUEST"));
    }

    @Test
    void theInvitationHasDefaultsUntilSaved() throws Exception {
        String host = customer();
        LocalDate date = nextDate();
        long event = createEvent(host, date, 50);
        String url = "/api/events/" + event + "/invitation";

        getAs(url, host)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.saved").value(false))
                .andExpect(jsonPath("$.data.templateCode").value("classic"))
                .andExpect(jsonPath("$.data.title").value("Test party"))
                .andExpect(jsonPath("$.data.venueText").value(nullValue()))
                .andExpect(jsonPath("$.data.collectDietary").value(true));

        putJson(url, host, "{\"title\":\"Party\",\"rsvpDeadline\":\"" + date.plusDays(1) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.rsvpDeadline").value("The RSVP deadline must be on or before the event date."));
        putJson(url, host, "{\"title\":\"Party\",\"templateCode\":\"gold\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.templateCode").isString());
        putJson(url, host, "{\"title\":\"  \"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").isString());

        putJson(url, host, """
                {"title":" Riya turns 7! ","templateCode":"festive","hostNames":"Neha & Arjun",
                 "message":"Come for cake and games.","venueText":"Club House, Baner, Pune","dressCode":"  ",
                 "rsvpDeadline":"%s","collectDietary":false}""".formatted(date))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Invitation saved."))
                .andExpect(jsonPath("$.data.saved").value(true))
                .andExpect(jsonPath("$.data.title").value("Riya turns 7!"))
                .andExpect(jsonPath("$.data.dressCode").value(nullValue()))
                .andExpect(jsonPath("$.data.collectDietary").value(false));
        putJson(url, host, "{\"title\":\"Riya turns 7!\"}")
                .andExpect(jsonPath("$.data.templateCode").value("classic"))
                .andExpect(jsonPath("$.data.hostNames").value(nullValue()))
                .andExpect(jsonPath("$.data.rsvpDeadline").value(nullValue()))
                .andExpect(jsonPath("$.data.collectDietary").value(true));
        getAs(url, host).andExpect(jsonPath("$.data.saved").value(true));
    }

    @Test
    void onlyMembersSeeTheGuestListAndClosedEventsCannotChange() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        long other = createEvent(host, nextDate(), 50);
        long guest = addGuest(host, event, "{\"name\":\"Ravi\"}");
        String url = "/api/events/" + event + "/guests";

        getAs(url, customer()).andExpect(status().isNotFound());
        getAs("/api/events/" + event + "/invitation", customer()).andExpect(status().isNotFound());
        postJson(url, customer(), "{\"name\":\"Gatecrasher\"}").andExpect(status().isNotFound());
        getAs(url, vendor(MARIGOLD_LOGIN)).andExpect(status().isForbidden());
        mvc.perform(get(url)).andExpect(status().isUnauthorized());
        putJson("/api/events/" + other + "/guests/" + guest, host, "{\"name\":\"Moved\"}")
                .andExpect(status().isNotFound());

        var e = events.findById(event).orElseThrow();
        e.setStatus(EventStatus.CANCELLED);
        events.save(e);
        getAs(url, host)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canEdit").value(false))
                .andExpect(jsonPath("$.data.guests", hasSize(1)));
        postJson(url, host, "{\"name\":\"Late\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
        putJson(url + "/" + guest + "/rsvp", host, "{\"response\":\"DECLINED\"}")
                .andExpect(status().isConflict());
        putJson("/api/events/" + event + "/invitation", host, "{\"title\":\"X\"}")
                .andExpect(status().isConflict());
    }

    @Test
    void anEventWithPlansAndGuestsCanBeDeleted() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String base = "/api/events/" + event;
        putJson(base + "/budget", host, """
                {"totalBudget":1000,"categories":[{"name":"Venue","allocated":500}]}""")
                .andExpect(status().isOk());
        postJson(base + "/expenses", host, "{\"title\":\"Advance\",\"amount\":100}")
                .andExpect(status().isCreated());
        postJson(base + "/tasks", host, "{\"title\":\"Hall\"}").andExpect(status().isCreated());
        String token = read(postJson(base + "/guests", host, "{\"name\":\"Ravi\"}")
                .andExpect(status().isCreated()), "$.data.rsvpToken");
        putJson(base + "/invitation", host, "{\"title\":\"Party\"}").andExpect(status().isOk());

        deleteAs(base, host).andExpect(status().isOk());
        getAs(base, host).andExpect(status().isNotFound());
        mvc.perform(get("/api/rsvp/" + token)).andExpect(status().isNotFound());
    }
}
