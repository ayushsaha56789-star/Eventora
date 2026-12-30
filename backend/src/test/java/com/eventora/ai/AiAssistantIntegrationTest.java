package com.eventora.ai;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.lessThanOrEqualTo;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.team.TeamTestSupport;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The assistant without a Gemini key (the test profile sets none): free chat is off, every quick
 * tool gives its built-in answer, and conversations and "add to my checklist" work as usual.
 */
class AiAssistantIntegrationTest extends TeamTestSupport {

    private static final List<String> TOOLS = List.of("plan-event", "create-budget", "find-vendors",
            "suggest-themes", "create-checklist", "explain-budget");

    @Autowired
    private JdbcTemplate jdbc;

    private ResultActions tool(String auth, String tool, String json) throws Exception {
        return postJson("/api/ai/actions/" + tool, auth, json);
    }

    @Test
    void withoutAKeyTheStatusSaysNotConfigured() throws Exception {
        getAs("/api/ai/status", customer())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.state").value("NOT_CONFIGURED"))
                .andExpect(jsonPath("$.data.chatEnabled").value(false))
                .andExpect(jsonPath("$.data.availableActions", hasSize(6)))
                .andExpect(jsonPath("$.data.availableActions[0]").value("plan-event"))
                .andExpect(jsonPath("$.data.dailyLimit").value(nullValue()))
                .andExpect(jsonPath("$.data.remainingToday").value(nullValue()))
                .andExpect(jsonPath("$.data.resetsAt").value(nullValue()));

        // Any signed-in user may read the status; the rest is for customers.
        String vendor = vendor(MARIGOLD_LOGIN);
        getAs("/api/ai/status", vendor).andExpect(status().isOk());
        getAs("/api/ai/conversations", vendor).andExpect(status().isForbidden());
        postJson("/api/ai/chat", vendor, "{\"message\":\"Hello\"}").andExpect(status().isForbidden());
        mvc.perform(get("/api/ai/status")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/ai/chat").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"Hi\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void chatNeedsTheModelAndAValidQuestion() throws Exception {
        String customer = customer();
        postJson("/api/ai/chat", customer, "{\"message\":\"Which caterer should I book?\"}")
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("AI_NOT_CONFIGURED"));

        postJson("/api/ai/chat", customer, "{\"message\":\"  \"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.message").value(notNullValue()));
        postJson("/api/ai/chat", customer, "{\"message\":\"%s\"}".formatted("a".repeat(1001)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.message").value(notNullValue()));
        postJson("/api/ai/chat", customer, "{\"message\":\"Hi\",\"language\":\"fr\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.language").value(notNullValue()));
        postJson("/api/ai/chat", customer, "{\"message\":\"Hi\",\"eventId\":0}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.eventId").value(notNullValue()));
        getAs("/api/ai/conversations", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(0)));
    }

    @Test
    void everyQuickToolAnswersWithItsBuiltInAnswer() throws Exception {
        Person owner = person("Asha Verma");
        long event = eventOf(owner);

        ResultActions first = tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.title").value("Plan my event"))
                .andExpect(jsonPath("$.data.conversation.event.id").value(event))
                .andExpect(jsonPath("$.data.conversation.event.title").value("Test party"))
                .andExpect(jsonPath("$.data.conversation.messageCount").value(2))
                .andExpect(jsonPath("$.data.question.role").value("USER"))
                .andExpect(jsonPath("$.data.question.content").value("Plan my event"))
                .andExpect(jsonPath("$.data.question.action").value("plan-event"))
                .andExpect(jsonPath("$.data.question.source").value(nullValue()))
                .andExpect(jsonPath("$.data.question.result").value(nullValue()))
                .andExpect(jsonPath("$.data.answer.role").value("ASSISTANT"))
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.answer.content").value(notNullValue()))
                .andExpect(jsonPath("$.data.answer.result.kind").value("PLAN"))
                .andExpect(jsonPath("$.data.answer.result.summary").value(notNullValue()))
                .andExpect(jsonPath("$.data.answer.result.steps", hasSize(greaterThan(2))))
                .andExpect(jsonPath("$.data.answer.result.steps", hasSize(lessThanOrEqualTo(AiTools.PLAN_MAX))))
                .andExpect(jsonPath("$.data.answer.result.steps[0].title").value(notNullValue()))
                .andExpect(jsonPath("$.data.status.state").value("NOT_CONFIGURED"));
        long conversation = longAt(first, "$.data.conversation.id");
        String inConversation = "{\"eventId\":%d,\"conversationId\":%d}".formatted(event, conversation);

        tool(owner.auth(), "create-budget", inConversation)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.id").value(conversation))
                .andExpect(jsonPath("$.data.conversation.messageCount").value(4))
                .andExpect(jsonPath("$.data.answer.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.answer.result.kind").value("BUDGET"))
                .andExpect(jsonPath("$.data.answer.result.suggestion.totalBudget").value(100000))
                .andExpect(jsonPath("$.data.answer.result.suggestion.rows", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.data.answer.result.notes", hasSize(greaterThan(0))));
        tool(owner.auth(), "find-vendors", inConversation)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.result.kind").value("VENDORS"))
                .andExpect(jsonPath("$.data.answer.result.city").value("Pune"))
                .andExpect(jsonPath("$.data.answer.result.picks", hasSize(lessThanOrEqualTo(AiTools.PICKS_MAX))))
                .andExpect(jsonPath("$.data.answer.result.picks[*].vendor.city", everyItem(
                        org.hamcrest.Matchers.equalTo("Pune"))));
        tool(owner.auth(), "suggest-themes", inConversation)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.result.kind").value("THEMES"))
                .andExpect(jsonPath("$.data.answer.result.themes", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.data.answer.result.themes", hasSize(lessThanOrEqualTo(AiTools.THEMES_MAX))))
                .andExpect(jsonPath("$.data.answer.result.themes[0].colours", hasSize(greaterThan(0))));
        tool(owner.auth(), "create-checklist", inConversation)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answer.result.kind").value("CHECKLIST"))
                .andExpect(jsonPath("$.data.answer.result.items", hasSize(greaterThan(2))))
                .andExpect(jsonPath("$.data.answer.result.appliedAt").value(nullValue()));
        tool(owner.auth(), "explain-budget", "{\"eventId\":%d,\"conversationId\":%d,\"note\":\"Keep it simple\"}"
                .formatted(event, conversation))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.messageCount").value(12))
                .andExpect(jsonPath("$.data.question.content").value("Explain my budget: Keep it simple"))
                .andExpect(jsonPath("$.data.answer.result.kind").value("BUDGET_EXPLANATION"))
                .andExpect(jsonPath("$.data.answer.result.totals.totalBudget").value(100000))
                .andExpect(jsonPath("$.data.answer.result.points", hasSize(greaterThan(0))));

        // Read back: every result is kept with its kind.
        getAs("/api/ai/conversations/" + conversation, owner.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.messageCount").value(12))
                .andExpect(jsonPath("$.data.messages", hasSize(12)))
                .andExpect(jsonPath("$.data.messages[0].role").value("USER"))
                .andExpect(jsonPath("$.data.messages[1].result.kind").value("PLAN"))
                .andExpect(jsonPath("$.data.messages[3].result.kind").value("BUDGET"))
                .andExpect(jsonPath("$.data.messages[5].result.kind").value("VENDORS"))
                .andExpect(jsonPath("$.data.messages[7].result.kind").value("THEMES"))
                .andExpect(jsonPath("$.data.messages[9].result.kind").value("CHECKLIST"))
                .andExpect(jsonPath("$.data.messages[11].result.kind").value("BUDGET_EXPLANATION"))
                .andExpect(jsonPath("$.data.messages[11].result.totals.totalBudget").value(100000));
    }

    @Test
    void quickToolsAnswerInHindi() throws Exception {
        Person owner = person("Ravi Kumar");
        long event = eventOf(owner);
        tool(owner.auth(), "suggest-themes", "{\"eventId\":%d,\"language\":\"hi\"}".formatted(event))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.question.content").value(AiTexts.label("hi", AiAction.SUGGEST_THEMES)))
                .andExpect(jsonPath("$.data.answer.result.themes[0].name").value(notNullValue()));
        assertThat(AiTexts.label("hi", AiAction.SUGGEST_THEMES)).isNotEqualTo("Suggest themes");
    }

    @Test
    void quickToolsCheckTheToolTheEventAndTheConversation() throws Exception {
        Person owner = person("Meera Shah");
        Person other = person("Kabir Rao");
        long event = eventOf(owner);
        long otherEvent = eventOf(owner);
        long othersOwn = eventOf(other);

        tool(owner.auth(), "book-everything", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isNotFound());
        tool(owner.auth(), "plan-event", "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.eventId").value(notNullValue()));
        tool(owner.auth(), "plan-event", "{\"eventId\":%d,\"note\":\"%s\"}".formatted(event, "n".repeat(301)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").value(notNullValue()));
        // Someone else's event is not found, as everywhere under /api/events.
        tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(othersOwn))
                .andExpect(status().isNotFound());

        long conversation = longAt(tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk()), "$.data.conversation.id");
        // A conversation stays about the event it started with.
        tool(owner.auth(), "plan-event", "{\"eventId\":%d,\"conversationId\":%d}".formatted(otherEvent, conversation))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.eventId").value(notNullValue()));
        // Another customer's conversation is not found.
        tool(other.auth(), "plan-event", "{\"eventId\":%d,\"conversationId\":%d}".formatted(othersOwn, conversation))
                .andExpect(status().isNotFound());
        getAs("/api/ai/conversations/" + conversation, other.auth()).andExpect(status().isNotFound());
        deleteAs("/api/ai/conversations/" + conversation, other.auth()).andExpect(status().isNotFound());
        getAs("/api/ai/conversations/" + conversation, owner.auth()).andExpect(status().isOk());
    }

    @Test
    void conversationsAreListedNewestFirstAndDeleted() throws Exception {
        Person owner = person("Nisha Iyer");
        long event = eventOf(owner);
        long older = longAt(tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event)),
                "$.data.conversation.id");
        long newer = longAt(tool(owner.auth(), "suggest-themes", "{\"eventId\":%d}".formatted(event)),
                "$.data.conversation.id");

        getAs("/api/ai/conversations", owner.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(2)))
                .andExpect(jsonPath("$.data[0].id").value(newer))
                .andExpect(jsonPath("$.data[0].title").value("Suggest themes"))
                .andExpect(jsonPath("$.data[0].event.id").value(event))
                .andExpect(jsonPath("$.data[0].messageCount").value(2))
                .andExpect(jsonPath("$.data[0].lastMessageAt").value(notNullValue()))
                .andExpect(jsonPath("$.data[1].id").value(older));

        deleteAs("/api/ai/conversations/" + older, owner.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Conversation deleted."));
        getAs("/api/ai/conversations/" + older, owner.auth()).andExpect(status().isNotFound());
        deleteAs("/api/ai/conversations/" + older, owner.auth()).andExpect(status().isNotFound());
        getAs("/api/ai/conversations", owner.auth())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].id").value(newer));
    }

    @Test
    void aChecklistAnswerIsAddedOnceByAnEditor() throws Exception {
        Person owner = person("Dev Malhotra");
        Person viewer = person("Ira Malhotra");
        Person editor = person("Tara Malhotra");
        long event = eventOf(owner);
        join(owner, event, viewer, "VIEWER");
        join(owner, event, editor, "EDITOR");
        String tasks = "/api/events/" + event + "/tasks";

        // A viewer may ask for a checklist but not add it.
        ResultActions asked = tool(viewer.auth(), "create-checklist", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk());
        long viewersAnswer = longAt(asked, "$.data.answer.id");
        long viewersQuestion = longAt(asked, "$.data.question.id");
        postEmpty("/api/ai/messages/" + viewersAnswer + "/apply", viewer.auth())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("EVENT_READ_ONLY"));
        // Only the customer who asked can add their answer.
        postEmpty("/api/ai/messages/" + viewersAnswer + "/apply", owner.auth()).andExpect(status().isNotFound());

        // One task is already there; it is not added twice.
        ResultActions answer = tool(editor.auth(), "create-checklist", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk());
        long message = longAt(answer, "$.data.answer.id");
        int items = JsonPath.<List<?>>read(body(answer), "$.data.answer.result.items").size();
        String firstTitle = JsonPath.read(body(answer), "$.data.answer.result.items[0].title");
        postJson(tasks, owner.auth(), "{\"title\":\"%s\"}".formatted(firstTitle.toUpperCase()))
                .andExpect(status().isCreated());

        postEmpty("/api/ai/messages/" + message + "/apply", editor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.added").value(items - 1))
                .andExpect(jsonPath("$.message").value(startsWith("Added")))
                .andExpect(jsonPath("$.data.message.id").value(message))
                .andExpect(jsonPath("$.data.message.result.appliedAt").value(notNullValue()));
        getAs(tasks, owner.auth())
                .andExpect(jsonPath("$.data.tasks", hasSize(items)))
                .andExpect(jsonPath("$.data.tasks[?(@.suggested == true)]", hasSize(items - 1)))
                .andExpect(jsonPath("$.data.tasks[?(@.dueDate == null && @.suggested == true)]",
                        hasSize(lessThanOrEqualTo(items))));

        postEmpty("/api/ai/messages/" + message + "/apply", editor.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("AI_ALREADY_APPLIED"));
        getAs("/api/ai/conversations/" + longAt(answer, "$.data.conversation.id"), editor.auth())
                .andExpect(jsonPath("$.data.messages[1].result.appliedAt").value(notNullValue()));

        // Only checklist answers can be added.
        postEmpty("/api/ai/messages/" + viewersQuestion + "/apply", viewer.auth()).andExpect(status().isNotFound());
        long plan = longAt(tool(editor.auth(), "plan-event", "{\"eventId\":%d}".formatted(event)), "$.data.answer.id");
        postEmpty("/api/ai/messages/" + plan + "/apply", editor.auth()).andExpect(status().isNotFound());
        postEmpty("/api/ai/messages/999999999/apply", editor.auth()).andExpect(status().isNotFound());
        getAs(tasks, owner.auth()).andExpect(jsonPath("$.data.tasks", hasSize(items)))
                .andExpect(jsonPath("$.data.tasks[*].title", not(org.hamcrest.Matchers.hasItem(nullValue()))));
    }

    @Test
    void aCustomerKeepsTheirNewestFiftyConversations() throws Exception {
        Person owner = person("Lata Menon");
        long event = eventOf(owner);
        long userId = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, owner.email());
        for (int i = 1; i <= AiService.MAX_CONVERSATIONS; i++) {
            jdbc.update("""
                    INSERT INTO ai_conversations (user_id, title, message_count, last_message_at)
                    VALUES (?, ?, 0, now() - make_interval(days => ?))
                    """, userId, "Old " + i, i);
        }
        long oldest = jdbc.queryForObject("SELECT id FROM ai_conversations WHERE user_id = ? AND title = 'Old 50'",
                Long.class, userId);

        // A new conversation deletes the oldest.
        long newest = longAt(tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk()), "$.data.conversation.id");
        assertThat(conversationsOf(userId)).isEqualTo(AiService.MAX_CONVERSATIONS);
        getAs("/api/ai/conversations/" + oldest, owner.auth()).andExpect(status().isNotFound());
        getAs("/api/ai/conversations", owner.auth())
                .andExpect(jsonPath("$.data", hasSize(AiService.MAX_CONVERSATIONS)))
                .andExpect(jsonPath("$.data[0].id").value(newest))
                .andExpect(jsonPath("$.data[49].title").value("Old 49"));

        // Another question in a conversation the customer has deletes nothing.
        tool(owner.auth(), "suggest-themes", "{\"eventId\":%d,\"conversationId\":%d}".formatted(event, newest))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.messageCount").value(4));
        assertThat(conversationsOf(userId)).isEqualTo(AiService.MAX_CONVERSATIONS);
        getAs("/api/ai/conversations", owner.auth()).andExpect(jsonPath("$.data[49].title").value("Old 49"));
    }

    @Test
    void aSuspendedCustomerCantUseTheAssistant() throws Exception {
        Person owner = person("Kiran Joshi");
        long event = eventOf(owner);
        long conversation = longAt(tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk()), "$.data.conversation.id");
        jdbc.update("UPDATE users SET status = 'SUSPENDED' WHERE email = ?", owner.email());

        for (ResultActions refused : List.of(
                postJson("/api/ai/chat", owner.auth(), "{\"message\":\"Hello\"}"),
                tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event)),
                getAs("/api/ai/conversations", owner.auth()),
                getAs("/api/ai/conversations/" + conversation, owner.auth()),
                deleteAs("/api/ai/conversations/" + conversation, owner.auth()))) {
            refused.andExpect(status().isForbidden()).andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ai_conversations WHERE id = ?", Integer.class,
                conversation)).isOne();
    }

    @Test
    void aRemovedMemberKeepsTheirConversationButNoLongerSeesTheEvent() throws Exception {
        Person owner = person("Rohan Das");
        Person member = person("Sara Das");
        long event = eventOf(owner);
        long memberId = join(owner, event, member, "VIEWER");
        long conversation = longAt(tool(member.auth(), "plan-event", "{\"eventId\":%d}".formatted(event))
                .andExpect(status().isOk()), "$.data.conversation.id");
        getAs("/api/ai/conversations", member.auth()).andExpect(jsonPath("$.data[0].event.id").value(event));

        deleteAs("/api/events/" + event + "/members/" + memberId, owner.auth()).andExpect(status().isOk());
        jdbc.update("UPDATE events SET title = 'Renamed after Sara left' WHERE id = ?", event);

        getAs("/api/ai/conversations", member.auth())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].id").value(conversation))
                .andExpect(jsonPath("$.data[0].event").value(nullValue()));
        String opened = body(getAs("/api/ai/conversations/" + conversation, member.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversation.event").value(nullValue()))
                .andExpect(jsonPath("$.data.messages", hasSize(2))));
        assertThat(opened).doesNotContain("Renamed after Sara left");
        // Nor can they ask about it any more.
        tool(member.auth(), "plan-event", "{\"eventId\":%d,\"conversationId\":%d}".formatted(event, conversation))
                .andExpect(status().isNotFound());
        // The owner, still a member, sees it.
        tool(owner.auth(), "plan-event", "{\"eventId\":%d}".formatted(event)).andExpect(status().isOk());
        getAs("/api/ai/conversations", owner.auth()).andExpect(jsonPath("$.data[0].event.id").value(event));
    }

    private int conversationsOf(long userId) {
        return jdbc.queryForObject("SELECT count(*) FROM ai_conversations WHERE user_id = ?", Integer.class, userId);
    }
}
