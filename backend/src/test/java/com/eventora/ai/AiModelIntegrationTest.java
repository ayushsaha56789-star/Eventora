package com.eventora.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.time.IndiaTime;
import com.eventora.team.TeamTestSupport;
import com.jayway.jsonpath.JsonPath;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * The assistant with a Gemini key, talking to a pretend Gemini server on this machine: what is
 * sent (and what never is), how answers are cleaned and checked, and what happens when Google's
 * limit is reached, Google is down, an answer can't be used, or the day's answers are used up.
 * Its own Spring context, on the same embedded database as the other tests.
 */
class AiModelIntegrationTest extends TeamTestSupport {

    private static final String KEY = "test-key-not-real";
    private static final String MODEL = "gemini-test";
    private static final String PATH = "/v1beta/models/" + MODEL + ":generateContent";

    /** What the pretend server answers next, in order; with nothing queued it answers 500. */
    private static final Queue<Reply> REPLIES = new ConcurrentLinkedQueue<>();
    /** Every request it received. */
    private static final List<Call> CALLS = new CopyOnWriteArrayList<>();
    private static final AtomicInteger DAILY_LIMIT = new AtomicInteger(20);
    private static final HttpServer GEMINI = start();

    /** An answer, sent after {@code delayMillis}. */
    private record Reply(int status, String body, Map<String, String> headers, long delayMillis) {

        Reply(int status, String body, Map<String, String> headers) {
            this(status, body, headers, 0);
        }
    }

    private record Call(String method, String path, String query, String key, String body) {
    }

    @Autowired
    private JsonMapper json;

    @Autowired
    private GeminiModel model;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private AiCallGate gate;

    @TestConfiguration(proxyBeanMethods = false)
    static class Limit {

        /** Primary, so it is used instead of the admin setting's limit (setting/SettingsAiDailyLimit). */
        @Bean
        @Primary
        AiDailyLimit testDailyLimit() {
            return DAILY_LIMIT::get;
        }
    }

    @DynamicPropertySource
    static void gemini(DynamicPropertyRegistry registry) {
        registry.add("eventora.ai.gemini-key", () -> KEY);
        registry.add("eventora.ai.model", () -> MODEL);
        registry.add("eventora.ai.base-url", () -> "http://127.0.0.1:" + GEMINI.getAddress().getPort() + "/");
        registry.add("eventora.ai.timeout", () -> "2s");
        registry.add("eventora.ai.cool-down", () -> "60s");
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.createContext("/", exchange -> {
                try (exchange) {
                    String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                    CALLS.add(new Call(exchange.getRequestMethod(), exchange.getRequestURI().getPath(),
                            exchange.getRequestURI().getQuery(),
                            exchange.getRequestHeaders().getFirst("x-goog-api-key"), body));
                    Reply reply = REPLIES.poll();
                    if (reply == null) {
                        reply = new Reply(500, "{\"error\":{\"message\":\"No answer queued\"}}", Map.of());
                    }
                    if (reply.delayMillis() > 0) {
                        try {
                            Thread.sleep(reply.delayMillis());
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                            return;
                        }
                    }
                    reply.headers().forEach(exchange.getResponseHeaders()::add);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    byte[] out = reply.body().getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(reply.status(), out.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(out);
                    }
                }
            });
            // A slow answer mustn't hold up the next test's.
            server.setExecutor(Executors.newCachedThreadPool(r -> {
                Thread t = new Thread(r, "pretend-gemini");
                t.setDaemon(true);
                return t;
            }));
            server.start();
            return server;
        } catch (IOException e) {
            throw new UncheckedIOException("Could not start the pretend Gemini server", e);
        }
    }

    @AfterAll
    static void stop() {
        GEMINI.stop(0);
    }

    @BeforeEach
    void reset() {
        REPLIES.clear();
        CALLS.clear();
        DAILY_LIMIT.set(20);
        // Each test starts with the model ready, whatever the one before did to it.
        ReflectionTestUtils.setField(model, "quotaUntil", Instant.MIN);
        ReflectionTestUtils.setField(model, "unavailableUntil", Instant.MIN);
    }

    // ------------------------------------------------------------------ helpers

    /** Queues a normal Gemini answer whose text is {@code text}. */
    private void answer(String text) {
        answer(text, "STOP");
    }

    private void answer(String text, String finishReason) {
        Map<String, Object> candidate = Map.of(
                "content", Map.of("role", "model", "parts", List.of(
                        Map.of("text", "Thinking about it…", "thought", true),
                        Map.of("text", text))),
                "finishReason", finishReason);
        REPLIES.add(new Reply(200, json.writeValueAsString(Map.of("candidates", List.of(candidate))), Map.of()));
    }

    /** Queues a chat answer: the model's JSON {"reply": ...}. */
    private void reply(String text) {
        answer(json.writeValueAsString(Map.of("reply", text)));
    }

    private void failWith(int status, String body, Map<String, String> headers) {
        REPLIES.add(new Reply(status, body, headers));
    }

    private ResultActions chat(String auth, String json) throws Exception {
        return postJson("/api/ai/chat", auth, json);
    }

    private ResultActions tool(String auth, String tool, long event) throws Exception {
        return postJson("/api/ai/actions/" + tool, auth, "{\"eventId\":%d}".formatted(event));
    }

    private ResultActions aiStatus(String auth) throws Exception {
        return getAs("/api/ai/status", auth);
    }

    private static Instant nextIndiaMidnight() {
        return IndiaTime.startOfDay(IndiaTime.today(Clock.systemUTC()).plusDays(1));
    }

    // ------------------------------------------------------------------ chat

    @Test
    void chatAnswersFromTheModelWithoutTheCustomersDetails() throws Exception {
        Person owner = person("Asha Verma");
        long event = eventOf(owner);
        aiStatus(owner.auth())
                .andExpect(jsonPath("$.data.state").value("READY"))
                .andExpect(jsonPath("$.data.chatEnabled").value(true))
                .andExpect(jsonPath("$.data.dailyLimit").value(20))
                .andExpect(jsonPath("$.data.remainingToday").value(20))
                .andExpect(jsonPath("$.data.resetsAt").value(nextIndiaMidnight().toString()));

        String question = "Call me on +91 98765 43210 or mail asha.verma@example.com. What should I book first?";
        reply("## First steps\n- **Book** the venue first\n* Then the caterer\n\n\n1. Send the invitations");
        ResultActions first = chat(owner.auth(), "{\"message\":\"%s\",\"eventId\":%d}".formatted(question, event))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.question.role").value("USER"))
                .andExpect(jsonPath("$.data.question.content").value(question))
                .andExpect(jsonPath("$.data.answer.role").value("ASSISTANT"))
                .andExpect(jsonPath("$.data.answer.source").value("AI"))
                .andExpect(jsonPath("$.data.answer.action").value(nullValue()))
                .andExpect(jsonPath("$.data.answer.result").value(nullValue()))
                // Markdown taken out; list items kept as lines; at most one empty line in a row.
                .andExpect(jsonPath("$.data.answer.content").value(
                        "First steps\n• Book the venue first\n• Then the caterer\n\n• Send the invitations"))
                .andExpect(jsonPath("$.data.conversation.event.id").value(event))
                .andExpect(jsonPath("$.data.conversation.messageCount").value(2))
                .andExpect(jsonPath("$.data.status.remainingToday").value(19));
        long conversation = longAt(first, "$.data.conversation.id");

        assertThat(CALLS).hasSize(1);
        Call call = CALLS.getFirst();
        assertThat(call.method()).isEqualTo("POST");
        assertThat(call.path()).isEqualTo(PATH);
        // The key goes in a header, never in the address.
        assertThat(call.key()).isEqualTo(KEY);
        assertThat(call.query()).isNull();
        assertThat(call.body())
                .doesNotContain(KEY)
                // Contact details are taken out of what the customer wrote...
                .contains("[phone]", "[email]")
                .doesNotContain("98765", "asha.verma@example.com")
                // ...and the model never sees who the customer is or what they called the event.
                .doesNotContain("Asha", owner.email(), "Test party")
                .contains("- City: Pune", "- Guests: 60", "\"responseMimeType\":\"application/json\"");
        List<Map<String, Object>> contents = JsonPath.read(call.body(), "$.contents");
        assertThat(contents).hasSize(1);
        assertThat((String) JsonPath.read(call.body(), "$.contents[0].parts[0].text"))
                .startsWith("<customer>Call me on [phone] or mail [email].").endsWith("</customer>");

        // A second question in the same conversation: the model gets the conversation so far.
        reply("Book it about three months before.");
        chat(owner.auth(), "{\"message\":\"And the venue, how early?\",\"conversationId\":%d}".formatted(conversation))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.id").value(conversation))
                .andExpect(jsonPath("$.data.conversation.event.id").value(event))
                .andExpect(jsonPath("$.data.conversation.messageCount").value(4))
                .andExpect(jsonPath("$.data.answer.content").value("Book it about three months before."))
                .andExpect(jsonPath("$.data.status.remainingToday").value(18));
        String second = CALLS.get(1).body();
        assertThat((List<?>) JsonPath.read(second, "$.contents")).hasSize(3);
        assertThat((List<String>) JsonPath.read(second, "$.contents[*].role")).containsExactly("user", "model", "user");
        assertThat((String) JsonPath.read(second, "$.contents[0].parts[0].text")).contains("[phone]").doesNotContain("98765");
        assertThat((String) JsonPath.read(second, "$.contents[1].parts[0].text")).startsWith("First steps\n• Book");
        assertThat(second).doesNotContain("asha.verma@example.com", "Test party");

        // Without an event the model is told so.
        reply("Happy to help.");
        chat(owner.auth(), "{\"message\":\"Hello\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.event").value(nullValue()));
        assertThat(CALLS.get(2).body()).contains("hasn't chosen one of their events").doesNotContain("- City:");
    }

    @Test
    void anAnswerThatCantBeUsedStillCountsButARefusedCallDoesnt() throws Exception {
        Person owner = person("Ravi Kumar");
        long event = eventOf(owner);

        answer("This is not JSON");
        chat(owner.auth(), "{\"message\":\"Ideas?\",\"eventId\":%d}".formatted(event))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error.code").value("AI_BAD_RESPONSE"));
        answer(json.writeValueAsString(Map.of("reply", "Half an ans")), "MAX_TOKENS");
        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error.code").value("AI_BAD_RESPONSE"));
        answer(json.writeValueAsString(Map.of("reply", "  **  ")));
        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isBadGateway());
        // No candidate at all: Google blocked the question.
        failWith(200, "{\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}", Map.of());
        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isBadGateway());

        // Google refused the request itself (400): not counted.
        failWith(400, "{\"error\":{\"code\":400,\"message\":\"Invalid argument\"}}", Map.of());
        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error.code").value("AI_BAD_RESPONSE"));

        assertThat(CALLS).hasSize(5);
        // Nothing was saved. Google worked on the four answers, cut short or not, so they count
        // (as they do against the project's free quota); none of this pauses the model.
        getAs("/api/ai/conversations", owner.auth()).andExpect(jsonPath("$.data", hasSize(0)));
        aiStatus(owner.auth())
                .andExpect(jsonPath("$.data.state").value("READY"))
                .andExpect(jsonPath("$.data.remainingToday").value(16));
    }

    @Test
    void aSlowOrHugeAnswerStillCountsAndDoesntPauseTheModel() throws Exception {
        Person owner = person("Neel Gupta");
        long event = eventOf(owner);

        // Longer than eventora.ai.timeout (2 s here): the customer hears so at once.
        String late = json.writeValueAsString(Map.of("candidates", List.of(Map.of(
                "content", Map.of("role", "model", "parts", List.of(Map.of("text",
                        json.writeValueAsString(Map.of("reply", "Too late."))))),
                "finishReason", "STOP"))));
        REPLIES.add(new Reply(200, late, Map.of(), 4_000));
        long started = System.nanoTime();
        chat(owner.auth(), "{\"message\":\"Ideas?\",\"eventId\":%d}".formatted(event))
                .andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.error.code").value("AI_TIMEOUT"));
        assertThat(java.time.Duration.ofNanos(System.nanoTime() - started)).isLessThan(java.time.Duration.ofMillis(3_500));
        aiStatus(owner.auth())
                .andExpect(jsonPath("$.data.state").value("READY"))
                .andExpect(jsonPath("$.data.remainingToday").value(19));

        // More than 256 KB: read no further, and don't use it.
        answer(json.writeValueAsString(Map.of("reply", "word ".repeat(60_000))));
        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error.code").value("AI_BAD_RESPONSE"));
        // A quick tool answers anyway, from its built-in answer.
        REPLIES.add(new Reply(200, "{}", Map.of(), 4_000));
        tool(owner.auth(), "plan-event", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.status.state").value("READY"))
                .andExpect(jsonPath("$.data.status.remainingToday").value(17));
        assertThat(CALLS).hasSize(3);
    }

    @Test
    void onlyAFewQuestionsWaitForGoogleAtOnce() throws Exception {
        Person owner = person("Pooja Nair");
        long event = eventOf(owner);
        long userId = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, owner.email());

        List<AiCallGate.Pass> others = new ArrayList<>();
        try {
            for (long i = 1; i <= AiCallGate.MAX_AT_ONCE; i++) {
                others.add(gate.enter(-i));
            }
            // Every place is taken: chat is turned away at once, a quick tool gives its built-in answer.
            chat(owner.auth(), "{\"message\":\"Ideas?\",\"eventId\":%d}".formatted(event))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error.code").value("AI_BUSY"))
                    .andExpect(header().string("Retry-After", "10"));
            tool(owner.auth(), "plan-event", event)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"));
        } finally {
            others.forEach(AiCallGate.Pass::close);
        }

        // One question at a time per customer.
        try (AiCallGate.Pass asking = gate.enter(userId)) {
            chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                    .andExpect(status().isTooManyRequests())
                    .andExpect(jsonPath("$.error.code").value("AI_IN_PROGRESS"))
                    .andExpect(header().string("Retry-After", "5"));
        }
        // Nothing was sent or counted.
        assertThat(CALLS).isEmpty();
        aiStatus(owner.auth()).andExpect(jsonPath("$.data.remainingToday").value(20));

        reply("Now there's room.");
        chat(owner.auth(), "{\"message\":\"Ideas?\"}").andExpect(status().isOk());
        assertThat(gate.free()).isEqualTo(AiCallGate.MAX_AT_ONCE);
    }

    @Test
    void googlesLimitPausesTheModelAndQuickToolsStillAnswer() throws Exception {
        Person owner = person("Meera Iyer");
        long event = eventOf(owner);

        failWith(429, """
                {"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED",
                 "details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"37s"}]}}""", Map.of());
        String retry = chat(owner.auth(), "{\"message\":\"Ideas?\",\"eventId\":%d}".formatted(event))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("AI_QUOTA_EXCEEDED"))
                .andExpect(header().exists("Retry-After"))
                .andReturn().getResponse().getHeader("Retry-After");
        assertThat(Long.parseLong(retry)).isBetween(30L, 37L);

        Instant until = Instant.parse(JsonPath.read(body(aiStatus(owner.auth())
                .andExpect(jsonPath("$.data.state").value("QUOTA_USED"))
                .andExpect(jsonPath("$.data.chatEnabled").value(false))
                .andExpect(jsonPath("$.data.availableActions", hasSize(6)))
                // Google's limit, not the customer's: their answers are untouched.
                .andExpect(jsonPath("$.data.remainingToday").value(20))), "$.data.resetsAt"));
        assertThat(until).isBetween(Instant.now().plusSeconds(25), Instant.now().plusSeconds(38));

        // While paused nothing is sent: chat is refused and the quick tools give their built-in answer.
        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("AI_QUOTA_EXCEEDED"))
                .andExpect(header().exists("Retry-After"));
        tool(owner.auth(), "plan-event", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.answer.result.kind").value("PLAN"))
                .andExpect(jsonPath("$.data.status.state").value("QUOTA_USED"));
        assertThat(CALLS).hasSize(1);

        // A Retry-After header from Google wins over the delay in the body.
        ReflectionTestUtils.setField(model, "quotaUntil", Instant.MIN);
        failWith(429, "{\"error\":{\"details\":[{\"retryDelay\":\"37s\"}]}}", Map.of("Retry-After", "120"));
        String longer = chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isTooManyRequests())
                .andReturn().getResponse().getHeader("Retry-After");
        assertThat(Long.parseLong(longer)).isBetween(110L, 120L);
    }

    @Test
    void anOutagePausesTheModelForTheCoolDown() throws Exception {
        Person owner = person("Kabir Shah");
        long event = eventOf(owner);

        failWith(503, "{\"error\":{\"code\":503,\"message\":\"The model is overloaded.\",\"status\":\"UNAVAILABLE\"}}",
                Map.of());
        chat(owner.auth(), "{\"message\":\"Ideas?\",\"eventId\":%d}".formatted(event))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("AI_UNAVAILABLE"))
                .andExpect(header().string("Retry-After", "60"));
        aiStatus(owner.auth())
                .andExpect(jsonPath("$.data.state").value("UNAVAILABLE"))
                .andExpect(jsonPath("$.data.chatEnabled").value(false))
                .andExpect(jsonPath("$.data.remainingToday").value(20));

        chat(owner.auth(), "{\"message\":\"Ideas?\"}")
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "60"));
        tool(owner.auth(), "suggest-themes", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.answer.result.kind").value("THEMES"));
        assertThat(CALLS).hasSize(1);
    }

    // ------------------------------------------------------------------ quick tools

    @Test
    void aQuickToolUsesTheModelsAnswerOnlyWhenItChecksOut() throws Exception {
        Person owner = person("Nisha Rao");
        LocalDate date = nextDate();
        long event = createEvent(owner.auth(), date, 80);
        long weeksLeft = ChronoUnit.DAYS.between(today(), date) / 7;

        answer(json.writeValueAsString(Map.of(
                "summary", "**A calm plan** for your birthday.",
                "steps", List.of(
                        Map.of("title", "## Book the venue", "detail", "Visit two halls.", "weeksBefore", 999,
                                "serviceCode", " VENUES "),
                        Map.of("title", "book the venue", "detail", "The same step again."),
                        Map.of("title", "Send the invitations", "weeksBefore", 2, "serviceCode", "rockets"),
                        Map.of("title", "  ", "weeksBefore", 1)))));
        ResultActions plan = tool(owner.auth(), "plan-event", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("AI"))
                .andExpect(jsonPath("$.data.answer.action").value("plan-event"))
                .andExpect(jsonPath("$.data.answer.result.kind").value("PLAN"))
                .andExpect(jsonPath("$.data.answer.result.summary").value("A calm plan for your birthday."))
                // Duplicates and empty steps dropped; weeks kept before the event; unknown services left out.
                .andExpect(jsonPath("$.data.answer.result.steps", hasSize(2)))
                .andExpect(jsonPath("$.data.answer.result.steps[0].title").value("Book the venue"))
                .andExpect(jsonPath("$.data.answer.result.steps[0].weeksBefore").value((int) weeksLeft))
                .andExpect(jsonPath("$.data.answer.result.steps[0].service.code").value("venues"))
                .andExpect(jsonPath("$.data.answer.result.steps[1].title").value("Send the invitations"))
                .andExpect(jsonPath("$.data.answer.result.steps[1].detail").value(nullValue()))
                .andExpect(jsonPath("$.data.answer.result.steps[1].service").value(nullValue()))
                .andExpect(jsonPath("$.data.status.remainingToday").value(19));
        long conversation = longAt(plan, "$.data.conversation.id");
        String sent = CALLS.getFirst().body();
        assertThat((String) JsonPath.read(sent, "$.generationConfig.responseMimeType")).isEqualTo("application/json");
        assertThat((List<String>) JsonPath.read(sent, "$.generationConfig.responseJsonSchema.required"))
                .containsExactly("summary", "steps");
        assertThat(sent).contains("- Guests: 80").doesNotContain("Test party", owner.email());

        // An answer that doesn't check out: the built-in plan. Google answered, so it counts.
        answer(json.writeValueAsString(Map.of("summary", "Nothing to do.", "steps", List.of())));
        tool(owner.auth(), "plan-event", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.answer.result.steps", hasSize(greaterThanZero())))
                .andExpect(jsonPath("$.data.status.remainingToday").value(18));
        answer("{\"summary\": \"cut sh");
        tool(owner.auth(), "plan-event", event)
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.status.remainingToday").value(17));
        // Google down: still an answer, the model is paused, and nothing is counted.
        failWith(500, "{}", Map.of());
        tool(owner.auth(), "plan-event", event)
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.status.state").value("UNAVAILABLE"))
                .andExpect(jsonPath("$.data.status.remainingToday").value(17));
        assertThat(CALLS).hasSize(4);

        getAs("/api/ai/conversations/" + conversation, owner.auth())
                .andExpect(jsonPath("$.data.messages", hasSize(2)))
                .andExpect(jsonPath("$.data.messages[1].source").value("AI"))
                .andExpect(jsonPath("$.data.messages[1].result.steps[0].service.code").value("venues"));
    }

    @Test
    void theModelsChecklistIsAddedWithDatesCountedBackFromTheEvent() throws Exception {
        Person owner = person("Farah Khan");
        LocalDate date = today().plusDays(60);
        long event = createEvent(owner.auth(), date, 40);

        answer(json.writeValueAsString(Map.of("items", List.of(
                Map.of("title", "Book the photographer", "note", "Ask for **two** sample albums.", "daysBefore", 30,
                        "priority", "HIGH", "serviceCode", "photographers"),
                Map.of("title", "Order the cake", "daysBefore", 500, "priority", "urgent"),
                Map.of("title", "Book the photographer", "daysBefore", 10, "priority", "LOW")))));
        long message = longAt(tool(owner.auth(), "create-checklist", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("AI"))
                .andExpect(jsonPath("$.data.answer.result.kind").value("CHECKLIST"))
                .andExpect(jsonPath("$.data.answer.result.items", hasSize(2)))
                .andExpect(jsonPath("$.data.answer.result.items[0].note").value("Ask for two sample albums."))
                .andExpect(jsonPath("$.data.answer.result.items[0].priority").value("HIGH"))
                .andExpect(jsonPath("$.data.answer.result.items[1].daysBefore").value(60))
                .andExpect(jsonPath("$.data.answer.result.items[1].priority").value("MEDIUM"))
                .andExpect(jsonPath("$.data.answer.result.appliedAt").value(nullValue())), "$.data.answer.id");

        postEmpty("/api/ai/messages/" + message + "/apply", owner.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.added").value(2))
                .andExpect(jsonPath("$.message").value("Added 2 tasks to the checklist."))
                .andExpect(jsonPath("$.data.message.result.appliedAt").value(notNullValue()));
        String tasks = body(getAs("/api/events/" + event + "/tasks", owner.auth()).andExpect(status().isOk()));
        assertThat((List<?>) JsonPath.read(tasks, "$.data.tasks")).hasSize(2);
        List<Map<String, Object>> photo = JsonPath.read(tasks, "$.data.tasks[?(@.title == 'Book the photographer')]");
        assertThat(photo).hasSize(1);
        assertThat(photo.getFirst()).containsEntry("dueDate", date.minusDays(30).toString())
                .containsEntry("priority", "HIGH").containsEntry("suggested", true)
                .containsEntry("note", "Ask for two sample albums.");
        List<String> codes = JsonPath.read(tasks, "$.data.tasks[?(@.title == 'Book the photographer')].service.code");
        assertThat(codes).containsExactly("photographers");
        // 60 days before the event is today: never a date in the past.
        List<String> cake = JsonPath.read(tasks, "$.data.tasks[?(@.title == 'Order the cake')].dueDate");
        assertThat(cake).containsExactly(today().toString());
    }

    // ------------------------------------------------------------------ limits

    @Test
    void theDailyLimitCountsOnlyAnswers() throws Exception {
        DAILY_LIMIT.set(2);
        Person owner = person("Arjun Mehta");
        long event = eventOf(owner);

        reply("One.");
        chat(owner.auth(), "{\"message\":\"First?\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status.remainingToday").value(1));
        failWith(500, "{}", Map.of());
        chat(owner.auth(), "{\"message\":\"Second?\"}").andExpect(status().isServiceUnavailable());
        ReflectionTestUtils.setField(model, "unavailableUntil", Instant.MIN);
        reply("Two.");
        chat(owner.auth(), "{\"message\":\"Second again?\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status.state").value("QUOTA_USED"))
                .andExpect(jsonPath("$.data.status.chatEnabled").value(false))
                .andExpect(jsonPath("$.data.status.remainingToday").value(0));
        aiStatus(owner.auth())
                .andExpect(jsonPath("$.data.state").value("QUOTA_USED"))
                .andExpect(jsonPath("$.data.dailyLimit").value(2))
                .andExpect(jsonPath("$.data.remainingToday").value(0))
                .andExpect(jsonPath("$.data.resetsAt").value(nextIndiaMidnight().toString()));

        // Used up: no more model answers today, but the quick tools still answer.
        String retry = chat(owner.auth(), "{\"message\":\"Third?\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("AI_QUOTA_EXCEEDED"))
                .andReturn().getResponse().getHeader("Retry-After");
        assertThat(Long.parseLong(retry)).isBetween(1L, 86_400L);
        tool(owner.auth(), "create-checklist", event)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"));
        assertThat(CALLS).hasSize(3);

        // Another customer has their own answers.
        Person other = person("Zoya Ali");
        aiStatus(other.auth()).andExpect(jsonPath("$.data.remainingToday").value(2));

        // A limit of 0 turns the model off.
        DAILY_LIMIT.set(0);
        aiStatus(other.auth())
                .andExpect(jsonPath("$.data.state").value("NOT_CONFIGURED"))
                .andExpect(jsonPath("$.data.dailyLimit").value(nullValue()));
        chat(other.auth(), "{\"message\":\"Hi\"}")
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("AI_NOT_CONFIGURED"));
        tool(other.auth(), "plan-event", eventOf(other))
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"));
        assertThat(CALLS).hasSize(3);
    }

    @Test
    void aFullConversationTakesNoMoreMessages() throws Exception {
        Person owner = person("Dev Malhotra");
        long event = eventOf(owner);
        reply("Hello!");
        long conversation = longAt(chat(owner.auth(), "{\"message\":\"Hi\",\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk()), "$.data.conversation.id");
        jdbc.update("UPDATE ai_conversations SET message_count = ? WHERE id = ?", AiService.MAX_MESSAGES, conversation);

        chat(owner.auth(), "{\"message\":\"More?\",\"conversationId\":%d}".formatted(conversation))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("AI_CONVERSATION_FULL"));
        postJson("/api/ai/actions/plan-event", owner.auth(),
                "{\"eventId\":%d,\"conversationId\":%d}".formatted(event, conversation))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("AI_CONVERSATION_FULL"));
        assertThat(CALLS).hasSize(1);
        aiStatus(owner.auth()).andExpect(jsonPath("$.data.remainingToday").value(19));

        // A new conversation still works.
        reply("Sure.");
        chat(owner.auth(), "{\"message\":\"More?\",\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.messageCount").value(2));
    }

    @Test
    void questionsAreLimitedPerCustomerOverAShortWindow() throws Exception {
        DAILY_LIMIT.set(0);
        Person owner = person("Ishaan Bose");
        long event = eventOf(owner);
        // The window allows 60 questions and quick tools, answered by the model or not.
        for (int i = 0; i < 60; i++) {
            tool(owner.auth(), "suggest-themes", event).andExpect(status().isOk());
        }
        tool(owner.auth(), "suggest-themes", event)
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"))
                .andExpect(header().exists("Retry-After"));
        chat(owner.auth(), "{\"message\":\"Hi\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
        // Reading isn't limited, and other customers aren't affected.
        aiStatus(owner.auth()).andExpect(status().isOk());
        getAs("/api/ai/conversations", owner.auth()).andExpect(status().isOk());
        Person other = person("Tara Sen");
        tool(other.auth(), "suggest-themes", eventOf(other)).andExpect(status().isOk());
    }

    private static org.hamcrest.Matcher<Integer> greaterThanZero() {
        return org.hamcrest.Matchers.greaterThan(0);
    }
}
