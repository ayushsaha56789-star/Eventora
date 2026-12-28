package com.eventora.budget;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** The budget, its categories, expenses and how bookings count against it. */
class BudgetIntegrationTest extends BookingTestSupport {

    @Autowired
    private EventRepository events;

    private ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions deleteAs(String url, String auth) throws Exception {
        return mvc.perform(delete(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    private static long id(ResultActions result, String path) throws Exception {
        return ((Number) JsonPath.read(result.andReturn().getResponse().getContentAsString(), path)).longValue();
    }

    private long addExpense(String auth, long event, String json) throws Exception {
        return id(postJson("/api/events/" + event + "/expenses", auth, json).andExpect(status().isCreated()),
                "$.data.id");
    }

    @Test
    void aNewEventHasAnEmptyBudget() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);

        getAs("/api/events/" + event + "/budget", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canEdit").value(true))
                .andExpect(jsonPath("$.data.categories", hasSize(0)))
                .andExpect(jsonPath("$.data.bookings", hasSize(0)))
                .andExpect(jsonPath("$.data.expenses", hasSize(0)))
                .andExpect(jsonPath("$.data.totals.totalBudget").value(100000.0))
                .andExpect(jsonPath("$.data.totals.committed").value(0.0))
                .andExpect(jsonPath("$.data.totals.remaining").value(100000.0))
                .andExpect(jsonPath("$.data.totals.budgetPerGuest").value(2000.0))
                .andExpect(jsonPath("$.data.totals.usedPercent").value(0))
                .andExpect(jsonPath("$.data.alerts", hasSize(0)));
    }

    @Test
    void thePlanIsReplacedAndCategoriesCanSwapNames() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        String url = "/api/events/" + event + "/budget";

        ResultActions saved = putJson(url, customer, """
                {"totalBudget":200000,"categories":[
                  {"name":"Catering","serviceCode":"caterers","allocated":80000},
                  {"name":"Decor","serviceCode":"decorators","allocated":30000},
                  {"name":"Return gifts","allocated":10000.5}]}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Budget saved."))
                .andExpect(jsonPath("$.data.categories[*].name", contains("Catering", "Decor", "Return gifts")))
                .andExpect(jsonPath("$.data.categories[0].service.code").value("caterers"))
                .andExpect(jsonPath("$.data.categories[2].service").doesNotExist())
                .andExpect(jsonPath("$.data.totals.totalBudget").value(200000.0))
                .andExpect(jsonPath("$.data.totals.allocated").value(120000.5))
                .andExpect(jsonPath("$.data.totals.unallocated").value(79999.5));
        long catering = id(saved, "$.data.categories[0].id");
        long decor = id(saved, "$.data.categories[1].id");

        // The total is the event's own, so the event shows it too.
        getAs("/api/events/" + event, customer).andExpect(jsonPath("$.data.totalBudget").value(200000.0));

        // Swap the names and services of two categories and drop the third, in one request.
        putJson(url, customer, """
                {"totalBudget":150000,"categories":[
                  {"id":%d,"name":"Decor","serviceCode":"decorators","allocated":40000},
                  {"id":%d,"name":"Catering","serviceCode":"caterers","allocated":60000}]}"""
                .formatted(catering, decor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.categories[*].id", contains((int) catering, (int) decor)))
                .andExpect(jsonPath("$.data.categories[*].name", contains("Decor", "Catering")))
                .andExpect(jsonPath("$.data.categories[*].service.code", contains("decorators", "caterers")))
                .andExpect(jsonPath("$.data.totals.allocated").value(100000.0));

        // An empty list and no total clears the plan.
        putJson(url, customer, """
                {"totalBudget":null,"categories":[]}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.categories", hasSize(0)))
                .andExpect(jsonPath("$.data.totals.totalBudget").doesNotExist())
                .andExpect(jsonPath("$.data.alerts[*].type", contains("NO_TOTAL")));
    }

    @Test
    void aWrongPlanChangesNothing() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        long other = createEvent(customer, nextDate(), 50);
        String url = "/api/events/" + event + "/budget";
        long foreign = id(putJson("/api/events/" + other + "/budget", customer, """
                {"totalBudget":1000,"categories":[{"name":"Venue","allocated":500}]}"""), "$.data.categories[0].id");

        putJson(url, customer, """
                {"totalBudget":1000,"categories":[
                  {"name":"Venue","allocated":100},{"name":" venue ","allocated":100}]}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields['categories[1].name']").isString());
        putJson(url, customer, """
                {"totalBudget":1000,"categories":[
                  {"name":"Food","serviceCode":"caterers","allocated":100},
                  {"name":"Snacks","serviceCode":"caterers","allocated":100},
                  {"name":"Magic","serviceCode":"wizards","allocated":100},
                  {"id":%d,"name":"Stolen","allocated":100}]}""".formatted(foreign))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['categories[1].serviceCode']").isString())
                .andExpect(jsonPath("$.error.fields['categories[2].serviceCode']").isString())
                .andExpect(jsonPath("$.error.fields['categories[3].id']").isString());
        putJson(url, customer, """
                {"totalBudget":-1,"categories":[{"name":"","allocated":-5}]}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.totalBudget").isString())
                .andExpect(jsonPath("$.error.fields['categories[0].name']").isString())
                .andExpect(jsonPath("$.error.fields['categories[0].allocated']").isString());
        String tooMany = IntStream.rangeClosed(1, BudgetService.MAX_CATEGORIES + 1)
                .mapToObj(i -> "{\"name\":\"C" + i + "\",\"allocated\":1}").collect(Collectors.joining(","));
        putJson(url, customer, "{\"totalBudget\":1000,\"categories\":[" + tooMany + "]}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.categories").isString());
        putJson(url, customer, "{\"totalBudget\":1000}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.categories").isString());

        // Nothing was saved, and the other event still has its own category.
        getAs(url, customer)
                .andExpect(jsonPath("$.data.categories", hasSize(0)))
                .andExpect(jsonPath("$.data.totals.totalBudget").value(100000.0));
        getAs("/api/events/" + other + "/budget", customer)
                .andExpect(jsonPath("$.data.categories[*].name", contains("Venue")));
    }

    @Test
    void bookingsAndExpensesCountAgainstTheirCategories() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        String lumen = vendor(LUMEN_LOGIN);
        long event = createEvent(customer, nextDate(), 50);
        String budget = "/api/events/" + event + "/budget";
        ResultActions plan = putJson(budget, customer, """
                {"totalBudget":30000,"categories":[
                  {"name":"Catering","serviceCode":"caterers","allocated":20000},
                  {"name":"Photos","serviceCode":"photographers","allocated":5000}]}""");
        long catering = id(plan, "$.data.categories[0].id");
        long photos = id(plan, "$.data.categories[1].id");

        // A request commits nothing yet; the package price shows as an estimate (250 x 50 guests).
        long snacks = request(customer, event, SAFFRON, packageId(SAFFRON, "Snacks & High Tea"), null, null);
        getAs(budget, customer)
                .andExpect(jsonPath("$.data.bookings[0].bookingId").value((int) snacks))
                .andExpect(jsonPath("$.data.bookings[0].bookingRef").isString())
                .andExpect(jsonPath("$.data.bookings[0].status").value("REQUESTED"))
                .andExpect(jsonPath("$.data.bookings[0].categoryId").value((int) catering))
                .andExpect(jsonPath("$.data.bookings[0].service.code").value("caterers"))
                .andExpect(jsonPath("$.data.bookings[0].committed").value(0.0))
                .andExpect(jsonPath("$.data.bookings[0].estimate").value(12500.0))
                .andExpect(jsonPath("$.data.bookings[0].estimateKind").value("PACKAGE"))
                .andExpect(jsonPath("$.data.totals.committed").value(0.0))
                .andExpect(jsonPath("$.data.totals.openEstimates").value(12500.0));

        // Accepted: the agreed amount is committed. A payment the vendor records counts as paid.
        postEmpty("/api/bookings/" + snacks + "/accept", saffron).andExpect(status().isOk());
        pay(saffron, snacks, "5000", "ADVANCE");

        // A quotation is the estimate for a booking still being discussed.
        long shoot = request(customer, event, LUMEN, null, null, null);
        quote(lumen, shoot, "40000", "10000");

        getAs(budget, customer)
                .andExpect(jsonPath("$.data.categories[0].committed").value(12500.0))
                .andExpect(jsonPath("$.data.categories[0].paid").value(5000.0))
                .andExpect(jsonPath("$.data.categories[0].pending").value(7500.0))
                .andExpect(jsonPath("$.data.categories[0].remaining").value(7500.0))
                .andExpect(jsonPath("$.data.categories[0].usedPercent").value(63))
                .andExpect(jsonPath("$.data.categories[0].bookingCount").value(1))
                .andExpect(jsonPath("$.data.categories[1].committed").value(0.0))
                .andExpect(jsonPath("$.data.categories[1].bookingCount").value(1))
                .andExpect(jsonPath("$.data.bookings[1].bookingId").value((int) shoot))
                .andExpect(jsonPath("$.data.bookings[1].categoryId").value((int) photos))
                .andExpect(jsonPath("$.data.bookings[1].estimate").value(40000.0))
                .andExpect(jsonPath("$.data.bookings[1].estimateKind").value("QUOTE"))
                .andExpect(jsonPath("$.data.totals.openEstimates").value(40000.0))
                .andExpect(jsonPath("$.data.totals.committed").value(12500.0))
                .andExpect(jsonPath("$.data.alerts", hasSize(0)));

        // Expenses outside Eventora: one uncategorised, one that takes catering over its share.
        String expenses = "/api/events/" + event + "/expenses";
        postJson(expenses, customer, """
                {"title":"Return gifts","amount":3000,"paidAmount":1000,"dueDate":"%s"}""".formatted(nextDate()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Expense added."))
                .andExpect(jsonPath("$.data.pending").value(2000.0))
                .andExpect(jsonPath("$.data.categoryId").doesNotExist());
        long sweets = addExpense(customer, event, """
                {"title":"Mithai from the local shop","amount":9000,"categoryId":%d}""".formatted(catering));

        getAs(budget, customer)
                .andExpect(jsonPath("$.data.categories[0].committed").value(21500.0))
                .andExpect(jsonPath("$.data.categories[0].over").value(true))
                .andExpect(jsonPath("$.data.categories[0].expenseCount").value(1))
                .andExpect(jsonPath("$.data.uncategorised.committed").value(3000.0))
                .andExpect(jsonPath("$.data.uncategorised.expenseCount").value(1))
                .andExpect(jsonPath("$.data.totals.committed").value(24500.0))
                .andExpect(jsonPath("$.data.totals.paid").value(6000.0))
                .andExpect(jsonPath("$.data.totals.pending").value(18500.0))
                .andExpect(jsonPath("$.data.totals.remaining").value(5500.0))
                .andExpect(jsonPath("$.data.alerts[*].type", contains("CATEGORY_OVER")))
                .andExpect(jsonPath("$.data.alerts[0].categoryId").value((int) catering))
                .andExpect(jsonPath("$.data.alerts[0].amount").value(1500.0))
                .andExpect(jsonPath("$.data.expenses", hasSize(2)));

        // At 90% of the total the planner is warned.
        putJson(expenses + "/" + sweets, customer, """
                {"title":"Mithai from the local shop","amount":11500,"paidAmount":11500,"categoryId":%d}"""
                .formatted(catering))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.amount").value(11500.0))
                .andExpect(jsonPath("$.data.pending").value(0.0));
        getAs(budget, customer)
                .andExpect(jsonPath("$.data.totals.committed").value(27000.0))
                .andExpect(jsonPath("$.data.totals.usedPercent").value(90))
                .andExpect(jsonPath("$.data.alerts[*].type", contains("NEAR_LIMIT", "CATEGORY_OVER")));

        // Removing the catering category leaves its booking and expense uncategorised.
        putJson(budget, customer, """
                {"totalBudget":30000,"categories":[
                  {"id":%d,"name":"Photos","serviceCode":"photographers","allocated":5000}]}""".formatted(photos))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings[0].categoryId").doesNotExist())
                .andExpect(jsonPath("$.data.uncategorised.committed").value(27000.0))
                .andExpect(jsonPath("$.data.uncategorised.bookingCount").value(1))
                .andExpect(jsonPath("$.data.uncategorised.expenseCount").value(2));
        getAs(expenses, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].categoryId", contains(null, null)));

        // Delete an expense.
        deleteAs(expenses + "/" + sweets, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Expense deleted."));
        getAs(expenses, customer).andExpect(jsonPath("$.data", hasSize(1)));
        deleteAs(expenses + "/" + sweets, customer).andExpect(status().isNotFound());
    }

    @Test
    void aCancelledBookingCountsOnlyWhatWasNotRefunded() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        long event = createEvent(customer, nextDate(), 40);
        long booking = request(customer, event, SAFFRON, packageId(SAFFRON, "Snacks & High Tea"), null, null);
        postEmpty("/api/bookings/" + booking + "/accept", saffron).andExpect(status().isOk());
        pay(saffron, booking, "4000", "ADVANCE");
        postJson("/api/bookings/" + booking + "/cancel", customer, """
                {"reason":"Plans changed"}""").andExpect(status().isOk());

        getAs("/api/events/" + event + "/budget", customer)
                .andExpect(jsonPath("$.data.bookings[0].status").value("CANCELLED"))
                .andExpect(jsonPath("$.data.bookings[0].committed").value(4000.0))
                .andExpect(jsonPath("$.data.bookings[0].paid").value(4000.0))
                .andExpect(jsonPath("$.data.totals.committed").value(4000.0));
    }

    @Test
    void expensesAreChecked() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        long other = createEvent(customer, nextDate(), 50);
        long foreign = id(putJson("/api/events/" + other + "/budget", customer, """
                {"totalBudget":1000,"categories":[{"name":"Venue","allocated":500}]}"""), "$.data.categories[0].id");
        String url = "/api/events/" + event + "/expenses";

        postJson(url, customer, """
                {"title":"Cake","amount":1000,"paidAmount":1500}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.paidAmount").isString());
        postJson(url, customer, """
                {"title":"Cake","amount":1000,"categoryId":%d}""".formatted(foreign))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.categoryId").isString());
        postJson(url, customer, """
                {"title":" ","amount":0,"note":"%s"}""".formatted("x".repeat(501)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").isString())
                .andExpect(jsonPath("$.error.fields.amount").isString())
                .andExpect(jsonPath("$.error.fields.note").isString());
        postJson(url, customer, """
                {"title":"Cake","amount":10.005}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.amount").isString());
        long other1 = addExpense(customer, other, """
                {"title":"Hall","amount":500}""");
        mvc.perform(put(url + "/" + other1).header(HttpHeaders.AUTHORIZATION, customer)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"title":"Hall","amount":600}"""))
                .andExpect(status().isNotFound());
        getAs(url, customer).andExpect(jsonPath("$.data", hasSize(0)));
    }

    @Test
    void theSuggestionSplitsTheTotalByTheEventTypesUsualShares() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        String url = "/api/events/" + event + "/budget/suggestion";

        // A birthday: venue 30, catering 30, decor 15, photos 10, DJ 10, cake 5 (of 1,00,000).
        getAs(url, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sample").value(true))
                .andExpect(jsonPath("$.data.totalBudget").value(100000.0))
                .andExpect(jsonPath("$.data.rows[*].service.code",
                        contains("venues", "caterers", "decorators", "photographers", "dj-entertainers", "bakers")))
                .andExpect(jsonPath("$.data.rows[*].amount",
                        contains(30000.0, 30000.0, 15000.0, 10000.0, 10000.0, 5000.0)))
                .andExpect(jsonPath("$.data.rows[0].essential").value(true))
                .andExpect(jsonPath("$.data.rows[5].essential").value(false));

        // Shares are rounded down to hundreds; the last takes the rest, so they add up exactly.
        putJson("/api/events/" + event + "/budget", customer, """
                {"totalBudget":123457,"categories":[]}""").andExpect(status().isOk());
        getAs(url, customer)
                .andExpect(jsonPath("$.data.rows[*].amount",
                        contains(37000.0, 37000.0, 18500.0, 12300.0, 12300.0, 6357.0)));

        // Nothing is saved by asking.
        getAs("/api/events/" + event + "/budget", customer).andExpect(jsonPath("$.data.categories", hasSize(0)));

        // Without a total there are only the shares.
        putJson("/api/events/" + event + "/budget", customer, """
                {"totalBudget":null,"categories":[]}""").andExpect(status().isOk());
        getAs(url, customer)
                .andExpect(jsonPath("$.data.totalBudget").doesNotExist())
                .andExpect(jsonPath("$.data.rows[0].percent").value(30.0))
                .andExpect(jsonPath("$.data.rows[0].amount").doesNotExist());
    }

    @Test
    void theBudgetExportsAsASafeCsvFile() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 50);
        putJson("/api/events/" + event + "/budget", customer, """
                {"totalBudget":50000,"categories":[{"name":"Decor, \\"premium\\"","serviceCode":"decorators","allocated":20000}]}""")
                .andExpect(status().isOk());
        addExpense(customer, event, """
                {"title":"=HYPERLINK(\\"http://example.test\\")","amount":1200,"note":"+ tip"}""");

        String csv = new String(mvc.perform(get("/api/events/" + event + "/budget/export.csv")
                        .header(HttpHeaders.AUTHORIZATION, customer))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/csv"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        containsString("attachment; filename=\"eventora-budget-" + event + ".csv\"")))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
                .andReturn().getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);

        org.assertj.core.api.Assertions.assertThat(csv)
                .startsWith("﻿\"Eventora budget\",\"Test party\"\r\n")
                .contains("\"Total budget\",50000.00\r\n")
                .contains("\"Decor, \"\"premium\"\"\",\"Decorators\",20000.00,0.00,0.00,0.00,20000.00,0\r\n")
                .contains("\"'=HYPERLINK(\"\"http://example.test\"\")\",,1200.00,0.00,1200.00,,\"'+ tip\"\r\n")
                .contains("\"Total\",,20000.00,1200.00,0.00,1200.00,48800.00,2\r\n");
    }

    @Test
    void onlyTheEventsMembersSeeItsBudget() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);
        long expense = addExpense(owner, event, """
                {"title":"Hall","amount":500}""");
        String stranger = customer();
        String budget = "/api/events/" + event + "/budget";
        String expenses = "/api/events/" + event + "/expenses";

        getAs(budget, stranger).andExpect(status().isNotFound());
        getAs(budget + "/suggestion", stranger).andExpect(status().isNotFound());
        getAs(budget + "/export.csv", stranger).andExpect(status().isNotFound());
        getAs(expenses, stranger).andExpect(status().isNotFound());
        putJson(budget, stranger, "{\"totalBudget\":1,\"categories\":[]}").andExpect(status().isNotFound());
        postJson(expenses, stranger, "{\"title\":\"X\",\"amount\":1}").andExpect(status().isNotFound());
        deleteAs(expenses + "/" + expense, stranger).andExpect(status().isNotFound());

        getAs(budget, vendor(SAFFRON_LOGIN)).andExpect(status().isForbidden());
        mvc.perform(get(budget)).andExpect(status().isUnauthorized());

        getAs(expenses, owner).andExpect(jsonPath("$.data[*].title", hasItem("Hall")));
    }

    @Test
    void aClosedEventsBudgetCanBeReadButNotChanged() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);
        long expense = addExpense(owner, event, """
                {"title":"Hall","amount":500}""");
        var e = events.findById(event).orElseThrow();
        e.setStatus(EventStatus.CANCELLED);
        events.save(e);

        getAs("/api/events/" + event + "/budget", owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canEdit").value(false));
        putJson("/api/events/" + event + "/budget", owner, "{\"totalBudget\":1,\"categories\":[]}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"))
                .andExpect(jsonPath("$.error.message", startsWith("This event is cancelled")));
        postJson("/api/events/" + event + "/expenses", owner, "{\"title\":\"X\",\"amount\":1}")
                .andExpect(status().isConflict());
        deleteAs("/api/events/" + event + "/expenses/" + expense, owner).andExpect(status().isConflict());
    }
}
