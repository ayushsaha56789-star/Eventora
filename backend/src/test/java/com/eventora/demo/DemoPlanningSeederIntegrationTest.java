package com.eventora.demo;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.time.IndiaTime;
import com.eventora.support.IntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.ResultActions;

/** The demo event's planning pages have DEMO DATA to show, loaded once. */
class DemoPlanningSeederIntegrationTest extends IntegrationTest {

    @Autowired
    private DemoPlanningSeeder seeder;

    private ResultActions getAs(String path, String token) throws Exception {
        return mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    private long demoEventId(String token) throws Exception {
        String body = getAs("/api/events", token).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<Integer> ids = JsonPath.read(body, "$.data[?(@.title == '%s')].id".formatted(
                DemoBookingSeeder.EVENT_TITLE.replace("'", "\\'")));
        return ids.getFirst();
    }

    @Test
    void theDemoEventHasATeamBudgetChecklistGuestsAndShortlist() throws Exception {
        String owner = loginDemo(DemoDataSeeder.CUSTOMER_EMAIL);
        long id = demoEventId(owner);

        getAs("/api/events/" + id + "/members", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.members", hasSize(2)))
                .andExpect(jsonPath("$.data.members[?(@.email == '%s')].role".formatted(DemoPlanningSeeder.COPLANNER_EMAIL))
                        .value(hasItem("EDITOR")))
                .andExpect(jsonPath("$.data.members[?(@.email == '%s')].status".formatted(DemoPlanningSeeder.COPLANNER_EMAIL))
                        .value(hasItem("ACCEPTED")));

        getAs("/api/events/" + id + "/budget", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.categories", hasSize(7)))
                .andExpect(jsonPath("$.data.categories[*].service.code", hasItem("photographers")))
                .andExpect(jsonPath("$.data.expenses", hasSize(3)))
                .andExpect(jsonPath("$.data.expenses[*].paidBy.name",
                        containsInAnyOrder(DemoPlanningSeeder.COPLANNER_NAME, "Demo Customer", "Demo Customer")));

        getAs("/api/events/" + id + "/tasks", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.summary.done").value(4))
                .andExpect(jsonPath("$.data.summary.open").value(greaterThan(0)))
                .andExpect(jsonPath("$.data.tasks[?(@.service.code == 'photographers')].done").value(everyItem(
                        org.hamcrest.Matchers.is(true))));

        getAs("/api/events/" + id + "/guests", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.summary.parties").value(8))
                .andExpect(jsonPath("$.data.summary.invitedParties").value(7))
                .andExpect(jsonPath("$.data.summary.attending").value(4))
                .andExpect(jsonPath("$.data.summary.declined").value(1))
                .andExpect(jsonPath("$.data.summary.pending").value(3))
                .andExpect(jsonPath("$.data.summary.expectedPeople").value(11));

        getAs("/api/events/" + id + "/invitation", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.saved").value(true))
                .andExpect(jsonPath("$.data.title").value("Ananya turns 7!"));

        getAs("/api/events/" + id + "/shortlist", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(2)))
                .andExpect(jsonPath("$.data.items[?(@.vendor.slug == 'beat-bazaar-djs-delhi')].up").value(hasItem(2)))
                .andExpect(jsonPath("$.data.items[*].down", hasItem(1)));
    }

    @Test
    void theCoPlannerSignsInAndPlansTheSameEvent() throws Exception {
        String coplanner = loginDemo(DemoPlanningSeeder.COPLANNER_EMAIL);
        long id = demoEventId(coplanner);

        getAs("/api/events/" + id + "/shortlist", coplanner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canVote").value(true));
        getAs("/api/events/" + id + "/tasks", coplanner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canEdit").value(true));
    }

    @Test
    void theDemoVendorHasTwoBlockedDays() throws Exception {
        LocalDate today = IndiaTime.today(Clock.systemUTC());
        LocalDate first = today.plusDays(DemoPlanningSeeder.BLOCKED_DAYS_AHEAD.getFirst());
        LocalDate last = today.plusDays(DemoPlanningSeeder.BLOCKED_DAYS_AHEAD.getLast());

        getAs("/api/vendors/me/calendar?from=" + first + "&to=" + last, loginDemo(DemoDataSeeder.VENDOR_EMAIL))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.days", hasSize(2)))
                .andExpect(jsonPath("$.data.days[*].blocked", everyItem(org.hamcrest.Matchers.is(true))))
                .andExpect(jsonPath("$.data.days[0].note").value("Booked outside Eventora (DEMO DATA)"));
    }

    @Test
    void runningAgainAddsNothing() throws Exception {
        seeder.run(null);

        String owner = loginDemo(DemoDataSeeder.CUSTOMER_EMAIL);
        long id = demoEventId(owner);
        getAs("/api/events/" + id + "/guests", owner).andExpect(jsonPath("$.data.summary.parties").value(8));
        getAs("/api/events/" + id + "/members", owner).andExpect(jsonPath("$.data.members", hasSize(2)));
        getAs("/api/events/" + id + "/budget", owner).andExpect(jsonPath("$.data.expenses", hasSize(3)));
        getAs("/api/events", owner).andExpect(jsonPath("$.data", hasSize(greaterThanOrEqualTo(1))));
    }
}
