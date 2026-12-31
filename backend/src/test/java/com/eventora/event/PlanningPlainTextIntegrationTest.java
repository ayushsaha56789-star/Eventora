package com.eventora.event;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.common.validation.PlainText;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The texts of an event that other people read (team members, guests on their RSVP link, vendors
 * who get a booking request) refuse control and hidden formatting characters. Each JSON text is
 * written with escapes such as {@code \\u202E}, so the character itself reaches the server.
 */
class PlanningPlainTextIntegrationTest extends BookingTestSupport {

    /** RSVP replies are limited per address, so this class replies from one no other test uses. */
    private static final String RSVP_ADDRESS = "192.0.2.211";

    private ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private static String read(ResultActions result, String path) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), path).toString();
    }

    @Test
    void eventsRefuseHiddenCharactersAndKeepHindiAndLineBreaks() throws Exception {
        String host = customer();

        postJson("/api/events", host, """
                {"title":"Riya \\u202E7 snrut","eventType":"birthday","eventDate":"%s","city":"Pu\\nne",
                 "venueAddress":"Club House\\u2066, Baner","description":"Cake\\u200B","guestCount":50}
                """.formatted(nextDate()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.title").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.city").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.venueAddress").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.description").value(PlainText.MESSAGE));

        postJson("/api/events", host, """
                {"title":"\\u0930\\u093F\\u092F\\u093E \\u0915\\u093E \\u091C\\u0928\\u094D\\u092E\\u0926\\u093F\\u0928",
                 "eventType":"birthday","eventDate":"%s","city":"Pune",
                 "description":"Cake at 6.\\nGames after.","guestCount":50}
                """.formatted(nextDate()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.title").value(
                        "\u0930\u093F\u092F\u093E \u0915\u093E \u091C\u0928\u094D\u092E\u0926\u093F\u0928"))
                .andExpect(jsonPath("$.data.description").value("Cake at 6.\nGames after."));
    }

    @Test
    void guestsTheInvitationAndRsvpRepliesRefuseHiddenCharacters() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String guests = "/api/events/" + event + "/guests";

        postJson(guests, host, "{\"name\":\"Mehta\\u202E family\",\"groupLabel\":\"Fam\\nily\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.groupLabel").value(PlainText.MESSAGE));
        // The email check lets the character through; the plain-text check does not.
        postJson(guests, host, "{\"name\":\"Mehta family\",\"email\":\"me\\u202Eh@example.com\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email").value(PlainText.MESSAGE));
        postJson(guests + "/bulk", host, "{\"guests\":[{\"name\":\"Asha\"},{\"name\":\"Ra\\u200Bvi\"}]}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['guests[1].name']").value(PlainText.MESSAGE));
        getAs(guests, host).andExpect(jsonPath("$.data.guests.length()").value(0));

        ResultActions added = postJson(guests, host, "{\"name\":\"Mehta family\",\"partySize\":3}")
                .andExpect(status().isCreated());
        String token = read(added, "$.data.rsvpToken");
        long guest = Long.parseLong(read(added, "$.data.id"));
        putJson(guests + "/" + guest + "/rsvp", host, "{\"response\":\"ATTENDING\",\"note\":\"Called \\u2067her\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").value(PlainText.MESSAGE));

        String invitation = "/api/events/" + event + "/invitation";
        putJson(invitation, host, """
                {"title":"Riya turns 7\\u202E","hostNames":"Neha\\n& Arjun","message":"Cake\\u2068 and games.",
                 "venueText":"Club House","dressCode":"Bright\\u2029colours"}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.hostNames").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.message").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.dressCode").value(PlainText.MESSAGE));
        putJson(invitation, host, """
                {"title":"Riya turns 7!","hostNames":"Neha & Arjun","message":"Cake and games.\\nSee you there.",
                 "venueText":"Club House,\\nBaner"}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.message").value("Cake and games.\nSee you there."));

        mvc.perform(post("/api/rsvp/" + token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"response\":\"ATTENDING\",\"attendeeCount\":2,\"note\":\"See you\\u202E!\"}")
                        .with(r -> {
                            r.setRemoteAddr(RSVP_ADDRESS);
                            return r;
                        }))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").value(PlainText.MESSAGE));
    }

    @Test
    void checklistBudgetShortlistAndTeamRefuseHiddenCharacters() throws Exception {
        String host = customer();
        long event = createEvent(host, nextDate(), 50);
        String base = "/api/events/" + event;

        postJson(base + "/tasks", host, "{\"title\":\"Book the \\u202Ephotographer\",\"note\":\"Ask\\u001B for albums\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.note").value(PlainText.MESSAGE));
        postJson(base + "/tasks", host, "{\"title\":\"Book the photographer\",\"note\":\"Ask for albums.\\nTwo quotes.\"}")
                .andExpect(status().isCreated());

        putJson(base + "/budget", host, """
                {"totalBudget":1000,"categories":[{"name":"Venue","allocated":500},{"name":"Food\\u2066","allocated":500}]}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['categories[1].name']").value(PlainText.MESSAGE));
        postJson(base + "/expenses", host, "{\"title\":\"Mithai\\nbox\",\"amount\":900,\"note\":\"Paid \\uFEFFcash\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.note").value(PlainText.MESSAGE));

        postJson(base + "/shortlist", host, "{\"vendorSlug\":\"%s\",\"note\":\"Ask \\u202Dfor a discount\"}"
                .formatted(MARIGOLD))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").value(PlainText.MESSAGE));

        postJson(base + "/members", host, "{\"email\":\"ri\\u202Eva@example.com\",\"role\":\"VIEWER\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email").value(PlainText.MESSAGE));
    }

    @Test
    void namesAndCitiesOnAnAccountRefuseHiddenCharacters() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Asha \\u202ERao","email":"%s","password":"Passw0rd!",
                         "city":"Pune\\u200B","businessName":"Royal\\u2066 Studio","vendorCategory":"photographers"}
                        """.formatted(uniqueEmail("plain"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.fullName").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.city").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.businessName").value(PlainText.MESSAGE));

        String user = customer();
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"Asha \\u202ERao\",\"city\":\"Nag\\u2028pur\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.fullName").value(PlainText.MESSAGE))
                .andExpect(jsonPath("$.error.fields.city").value(PlainText.MESSAGE));
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"\\u0906\\u0936\\u093E \\u0930\\u093E\\u0935\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fullName").value("\u0906\u0936\u093E \u0930\u093E\u0935"));
    }
}
