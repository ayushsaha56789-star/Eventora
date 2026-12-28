package com.eventora.checklist;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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

/** An event's checklist: tasks, ticking them off, the suggested plan and who may change it. */
class ChecklistIntegrationTest extends BookingTestSupport {

    @Autowired
    private EventRepository events;

    private ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions deleteAs(String url, String auth) throws Exception {
        return mvc.perform(delete(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    private static long id(ResultActions result) throws Exception {
        return ((Number) JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.data.id")).longValue();
    }

    private long addTask(String auth, long event, String json) throws Exception {
        return id(postJson("/api/events/" + event + "/tasks", auth, json).andExpect(status().isCreated()));
    }

    @Test
    void aTaskIsAddedChangedTickedAndDeleted() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        String url = "/api/events/" + event + "/tasks";

        getAs(url, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventId").value(event))
                .andExpect(jsonPath("$.data.canEdit").value(true))
                .andExpect(jsonPath("$.data.tasks", hasSize(0)))
                .andExpect(jsonPath("$.data.summary.total").value(0))
                .andExpect(jsonPath("$.data.summary.percentDone").value(0));

        LocalDate due = today().plusDays(5);
        ResultActions added = postJson(url, customer, """
                {"title":"  Shortlist photographers  ","note":"  Ask for albums  ","dueDate":"%s",
                 "priority":"HIGH","serviceCode":"photographers"}""".formatted(due))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Task added."))
                .andExpect(jsonPath("$.data.title").value("Shortlist photographers"))
                .andExpect(jsonPath("$.data.note").value("Ask for albums"))
                .andExpect(jsonPath("$.data.dueDate").value(due.toString()))
                .andExpect(jsonPath("$.data.priority").value("HIGH"))
                .andExpect(jsonPath("$.data.service.code").value("photographers"))
                .andExpect(jsonPath("$.data.service.name").value("Photographers"))
                .andExpect(jsonPath("$.data.done").value(false))
                .andExpect(jsonPath("$.data.doneAt").value(nullValue()))
                .andExpect(jsonPath("$.data.suggested").value(false))
                .andExpect(jsonPath("$.data.overdue").value(false));
        long task = id(added);

        putJson(url + "/" + task, customer, """
                {"title":"Book the photographer","note":" ","serviceCode":""}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Task updated."))
                .andExpect(jsonPath("$.data.title").value("Book the photographer"))
                .andExpect(jsonPath("$.data.note").value(nullValue()))
                .andExpect(jsonPath("$.data.dueDate").value(nullValue()))
                .andExpect(jsonPath("$.data.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.data.service").value(nullValue()));

        putJson(url + "/" + task + "/done", customer, "{\"done\":true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.done").value(true))
                .andExpect(jsonPath("$.data.doneAt").value(notNullValue()));
        getAs(url, customer)
                .andExpect(jsonPath("$.data.summary.done").value(1))
                .andExpect(jsonPath("$.data.summary.open").value(0))
                .andExpect(jsonPath("$.data.summary.percentDone").value(100));
        putJson(url + "/" + task + "/done", customer, "{\"done\":false}")
                .andExpect(jsonPath("$.data.done").value(false))
                .andExpect(jsonPath("$.data.doneAt").value(nullValue()));

        deleteAs(url + "/" + task, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Task deleted."));
        putJson(url + "/" + task + "/done", customer, "{\"done\":true}").andExpect(status().isNotFound());
        deleteAs(url + "/" + task, customer).andExpect(status().isNotFound());
        getAs(url, customer).andExpect(jsonPath("$.data.tasks", hasSize(0)));
    }

    @Test
    void openTasksComeFirstByDateThenPriority() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        LocalDate today = today();
        addTask(customer, event, "{\"title\":\"No date\"}");
        addTask(customer, event, "{\"title\":\"Later\",\"dueDate\":\"%s\"}".formatted(today.plusDays(20)));
        addTask(customer, event, "{\"title\":\"Soon low\",\"priority\":\"LOW\",\"dueDate\":\"%s\"}"
                .formatted(today.plusDays(2)));
        addTask(customer, event, "{\"title\":\"Soon high\",\"priority\":\"HIGH\",\"dueDate\":\"%s\"}"
                .formatted(today.plusDays(2)));
        addTask(customer, event, "{\"title\":\"Late\",\"dueDate\":\"%s\"}".formatted(today.minusDays(1)));
        addTask(customer, event, "{\"title\":\"Finished\",\"done\":true,\"dueDate\":\"%s\"}"
                .formatted(today.minusDays(4)));

        getAs("/api/events/" + event + "/tasks", customer)
                .andExpect(jsonPath("$.data.tasks[*].title",
                        contains("Late", "Soon high", "Soon low", "Later", "No date", "Finished")))
                .andExpect(jsonPath("$.data.tasks[0].overdue").value(true))
                .andExpect(jsonPath("$.data.tasks[5].overdue").value(false))
                .andExpect(jsonPath("$.data.tasks[5].doneAt").value(notNullValue()))
                .andExpect(jsonPath("$.data.summary.total").value(6))
                .andExpect(jsonPath("$.data.summary.done").value(1))
                .andExpect(jsonPath("$.data.summary.open").value(5))
                .andExpect(jsonPath("$.data.summary.overdue").value(1))
                .andExpect(jsonPath("$.data.summary.dueThisWeek").value(2))
                .andExpect(jsonPath("$.data.summary.percentDone").value(16));
    }

    @Test
    void theSuggestedTasksAreAddedOnce() throws Exception {
        String customer = customer();
        LocalDate date = nextDate();
        long event = createEvent(customer, date, 50);
        String url = "/api/events/" + event + "/tasks";
        addTask(customer, event, "{\"title\":\"BOOK THE VENUE\"}");

        postEmpty(url + "/suggested", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Suggested tasks added: 11."))
                .andExpect(jsonPath("$.data.added").value(11))
                .andExpect(jsonPath("$.data.checklist.tasks", hasSize(12)))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.suggested == true)]", hasSize(11)))
                .andExpect(jsonPath("$.data.checklist.tasks[*].title", not(hasItem("Book the venue"))))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.title == 'Book a caterer')].priority")
                        .value(hasItem("HIGH")))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.title == 'Book a caterer')].service.code")
                        .value(hasItem("caterers")))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.title == 'Order the cake')].priority")
                        .value(hasItem("MEDIUM")))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.title == 'Order the cake')].dueDate")
                        .value(hasItem(date.minusDays(21).toString())))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.title == 'Send the invitations')].dueDate")
                        .value(hasItem(date.minusDays(30).toString())))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.title == 'Settle balances and thank your vendors')].dueDate")
                        .value(hasItem(date.plusDays(2).toString())))
                .andExpect(jsonPath("$.data.checklist.tasks[?(@.suggested == true)].dueDate",
                        everyItem(not(nullValue()))));

        postEmpty(url + "/suggested", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("The suggested tasks are already on your checklist."))
                .andExpect(jsonPath("$.data.added").value(0))
                .andExpect(jsonPath("$.data.checklist.tasks", hasSize(12)));
    }

    @Test
    void aHindiUserGetsHindiSuggestions() throws Exception {
        String customer = customer();
        mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, customer)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"preferredLanguage\":\"hi\"}"))
                .andExpect(status().isOk());
        long event = createEvent(customer, nextDate(), 50);

        postEmpty("/api/events/" + event + "/tasks/suggested", customer)
                .andExpect(jsonPath("$.data.added").value(12))
                .andExpect(jsonPath("$.data.checklist.tasks[*].title", hasItem("वेन्यू बुक करें")))
                .andExpect(jsonPath("$.data.checklist.tasks[*].title", hasItem("केक का ऑर्डर दें")));
    }

    @Test
    void tasksAreChecked() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        String url = "/api/events/" + event + "/tasks";

        postJson(url, customer, "{\"title\":\"  \"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.title").exists());
        postJson(url, customer, "{\"title\":\"%s\"}".formatted("x".repeat(161)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").exists());
        postJson(url, customer, "{\"title\":\"Fireworks\",\"serviceCode\":\"fireworks\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.serviceCode").value("Unknown service type."));
        postJson(url, customer, "{\"title\":\"Odd\",\"priority\":\"URGENT\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("MALFORMED_REQUEST"));
        long task = addTask(customer, event, "{\"title\":\"Real\"}");
        putJson(url + "/" + task + "/done", customer, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.done").exists());

        getAs(url, customer).andExpect(jsonPath("$.data.tasks[*].title", contains("Real")));
    }

    @Test
    void onlyTheEventsMembersSeeItsChecklist() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);
        long task = addTask(owner, event, "{\"title\":\"Mine\"}");
        String url = "/api/events/" + event + "/tasks";
        String stranger = customer();

        getAs(url, stranger).andExpect(status().isNotFound());
        postJson(url, stranger, "{\"title\":\"X\"}").andExpect(status().isNotFound());
        postEmpty(url + "/suggested", stranger).andExpect(status().isNotFound());
        putJson(url + "/" + task, stranger, "{\"title\":\"X\"}").andExpect(status().isNotFound());
        putJson(url + "/" + task + "/done", stranger, "{\"done\":true}").andExpect(status().isNotFound());
        deleteAs(url + "/" + task, stranger).andExpect(status().isNotFound());

        long otherEvent = createEvent(stranger, nextDate(), 20);
        putJson("/api/events/" + otherEvent + "/tasks/" + task + "/done", stranger, "{\"done\":true}")
                .andExpect(status().isNotFound());

        getAs(url, vendor(SAFFRON_LOGIN)).andExpect(status().isForbidden());
        mvc.perform(get(url)).andExpect(status().isUnauthorized());

        getAs(url, owner)
                .andExpect(jsonPath("$.data.tasks[*].title", contains("Mine")))
                .andExpect(jsonPath("$.data.tasks[0].done").value(false));
    }

    @Test
    void aClosedEventsChecklistCanBeReadButNotChanged() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);
        long task = addTask(owner, event, "{\"title\":\"Hall\"}");
        var e = events.findById(event).orElseThrow();
        e.setStatus(EventStatus.COMPLETED);
        events.save(e);
        String url = "/api/events/" + event + "/tasks";

        getAs(url, owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canEdit").value(false))
                .andExpect(jsonPath("$.data.tasks", hasSize(1)));
        postJson(url, owner, "{\"title\":\"X\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
        postEmpty(url + "/suggested", owner).andExpect(status().isConflict());
        putJson(url + "/" + task + "/done", owner, "{\"done\":true}").andExpect(status().isConflict());
        deleteAs(url + "/" + task, owner).andExpect(status().isConflict());
    }
}
