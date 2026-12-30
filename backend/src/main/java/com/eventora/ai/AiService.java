package com.eventora.ai;

import com.eventora.ai.AiDtos.ActionRequest;
import com.eventora.ai.AiDtos.AiState;
import com.eventora.ai.AiDtos.ApplyResultDto;
import com.eventora.ai.AiDtos.ChatRequest;
import com.eventora.ai.AiDtos.ConversationDto;
import com.eventora.ai.AiDtos.ConversationSummaryDto;
import com.eventora.ai.AiDtos.EventRefDto;
import com.eventora.ai.AiDtos.ExchangeDto;
import com.eventora.ai.AiDtos.MessageDto;
import com.eventora.ai.AiDtos.StatusDto;
import com.eventora.ai.AiMessage.Role;
import com.eventora.ai.AiMessage.Source;
import com.eventora.ai.AiResults.AiResult;
import com.eventora.ai.AiResults.ChecklistResult;
import com.eventora.checklist.ChecklistService;
import com.eventora.checklist.ChecklistService.AssistantTask;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.config.AiProperties;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.user.User;
import com.eventora.user.UserService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * The AI assistant. Free chat needs the model; the quick tools always answer, from the model when
 * it can be used and the customer has answers left today, otherwise with their built-in answer.
 *
 * <p>The model is called outside any transaction: one transaction reads what the prompt needs,
 * a second one saves the question and its answer. At most three calls wait for Google at once, one
 * per customer ({@link AiCallGate}). A model answer is counted against the customer's daily limit
 * before the call, and given back only when Google refused the call or never got it: an answer that
 * can't be used, or one that took too long, still counts ({@link AiModelException#counted()}).
 */
@Service
public class AiService {

    private static final Logger log = LoggerFactory.getLogger(AiService.class);

    /** Questions and answers in one conversation (50 exchanges). */
    static final int MAX_MESSAGES = 100;
    /** Earlier messages sent with a chat question. */
    static final int HISTORY = 10;
    /** Conversations kept per customer: starting another deletes the oldest. The list shows them all. */
    static final int MAX_CONVERSATIONS = 50;

    private static final List<AiAction> ALL_ACTIONS = List.of(AiAction.values());

    private final AiProperties properties;
    private final ObjectProvider<AiDailyLimit> dailyLimitOverride;
    private final GeminiModel model;
    private final AiCallGate gate;
    private final AiTools tools;
    private final AiConversationRepository conversations;
    private final AiMessageRepository messages;
    private final EventAccess access;
    private final UserService users;
    private final ChecklistService checklist;
    private final JsonMapper json;
    private final Clock clock;
    private final TransactionTemplate readTx;
    private final TransactionTemplate writeTx;

    public AiService(AiProperties properties, ObjectProvider<AiDailyLimit> dailyLimitOverride, GeminiModel model,
                     AiCallGate gate, AiTools tools, AiConversationRepository conversations, AiMessageRepository messages,
                     EventAccess access, UserService users, ChecklistService checklist, JsonMapper json, Clock clock,
                     PlatformTransactionManager transactions) {
        this.properties = properties;
        this.dailyLimitOverride = dailyLimitOverride;
        this.model = model;
        this.gate = gate;
        this.tools = tools;
        this.conversations = conversations;
        this.messages = messages;
        this.access = access;
        this.users = users;
        this.checklist = checklist;
        this.json = json;
        this.clock = clock;
        this.readTx = new TransactionTemplate(transactions);
        this.readTx.setReadOnly(true);
        this.writeTx = new TransactionTemplate(transactions);
    }

    // ------------------------------------------------------------------ status

    public StatusDto status(Long userId) {
        int limit = dailyLimit();
        if (!model.configured() || limit <= 0) {
            return new StatusDto(AiState.NOT_CONFIGURED, false, ALL_ACTIONS, null, null, null);
        }
        LocalDate day = today();
        Instant midnight = IndiaTime.startOfDay(day.plusDays(1));
        int remaining = Math.max(0, limit - conversations.answersUsed(userId, day));
        if (remaining == 0) {
            return new StatusDto(AiState.QUOTA_USED, false, ALL_ACTIONS, limit, 0, midnight);
        }
        return switch (model.availability()) {
            case READY -> new StatusDto(AiState.READY, true, ALL_ACTIONS, limit, remaining, midnight);
            case QUOTA_USED -> new StatusDto(AiState.QUOTA_USED, false, ALL_ACTIONS, limit, remaining,
                    model.quotaUntil());
            case UNAVAILABLE -> new StatusDto(AiState.UNAVAILABLE, false, ALL_ACTIONS, limit, remaining, midnight);
            case NOT_CONFIGURED -> new StatusDto(AiState.NOT_CONFIGURED, false, ALL_ACTIONS, null, null, null);
        };
    }

    // ------------------------------------------------------------------ chat

    private record ChatContext(String language, Long conversationId, Long eventId, AiTools.Facts facts,
                               List<AiPrompt.Turn> history) {
    }

    public ExchangeDto chat(Long userId, ChatRequest request) {
        ChatContext ctx = readTx.execute(s -> {
            users.requireActive(userId);
            String language = language(userId, request.language());
            Long eventId = request.eventId();
            List<AiPrompt.Turn> history = List.of();
            if (request.conversationId() != null) {
                AiConversation conversation = ownConversation(userId, request.conversationId());
                eventId = sameEvent(conversation, request.eventId());
                history = history(conversation.getId());
            }
            AiTools.Facts facts = eventId == null ? null : tools.facts(access.member(userId, eventId).getEvent());
            return new ChatContext(language, request.conversationId(), eventId, facts, history);
        });

        int limit = dailyLimit();
        if (!model.configured() || limit <= 0) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED",
                    "The AI isn't set up on this server. The quick tools still work.");
        }
        switch (model.availability()) {
            case QUOTA_USED -> throw quotaUsed(model.quotaUntil());
            case UNAVAILABLE, NOT_CONFIGURED -> throw unavailable();
            case READY -> {
            }
        }
        LocalDate day = today();
        String reply;
        try (AiCallGate.Pass pass = gate.enter(userId)) {
            if (conversations.reserveAnswer(userId, day, limit) == 0) {
                throw quotaUsed(IndiaTime.startOfDay(day.plusDays(1)));
            }
            try {
                reply = tools.reply(model.ask(tools.chat(ctx.facts(), ctx.history(), request.message(),
                        ctx.language())));
            } catch (AiModelException e) {
                if (!e.counted()) {
                    conversations.releaseAnswer(userId, day);
                }
                throw failed(e);
            } catch (RuntimeException e) {
                conversations.releaseAnswer(userId, day);
                throw e;
            }
        }

        ExchangeDto saved = save(userId, ctx.conversationId(), ctx.eventId(), request.message().strip(), null,
                reply, null, Source.AI, null);
        return withStatus(saved, userId);
    }

    // ------------------------------------------------------------------ quick tools

    private record ActionContext(String content, AiTools.Draft draft) {
    }

    public ExchangeDto runAction(Long userId, String path, ActionRequest request) {
        AiAction action = AiAction.fromPath(path).orElseThrow(() -> ApiException.notFound("Quick tool"));
        String note = request.note() == null || request.note().isBlank() ? null : request.note().strip();
        ActionContext ctx = readTx.execute(s -> {
            users.requireActive(userId);
            String language = language(userId, request.language());
            if (request.conversationId() != null) {
                sameEvent(ownConversation(userId, request.conversationId()), request.eventId());
            }
            Event event = access.member(userId, request.eventId()).getEvent();
            String label = AiTexts.label(language, action);
            return new ActionContext(note == null ? label : label + ": " + note,
                    tools.draft(action, userId, event, language, note));
        });

        AiTools.Draft draft = ctx.draft();
        AiResult result = draft.fallback();
        Source source = Source.FALLBACK;
        if (draft.prompt() != null && modelReady()) {
            AiResult answer = modelAnswer(userId, action, draft);
            if (answer != null) {
                result = answer;
                source = Source.AI;
            }
        }

        ExchangeDto saved = save(userId, request.conversationId(), request.eventId(), ctx.content(), action,
                draft.content(), write(result), source, result);
        return withStatus(saved, userId);
    }

    /**
     * The model's answer for a quick tool, or null for its built-in answer: when the AI is busy,
     * today's answers are used, or the model sent nothing usable.
     */
    private AiResult modelAnswer(Long userId, AiAction action, AiTools.Draft draft) {
        Optional<AiCallGate.Pass> place = gate.tryEnter(userId);
        if (place.isEmpty()) {
            log.info("AI quick tool {} answered without the model: the AI is busy", action.path());
            return null;
        }
        try (AiCallGate.Pass pass = place.get()) {
            LocalDate day = today();
            if (conversations.reserveAnswer(userId, day, dailyLimit()) == 0) {
                return null;
            }
            String text;
            try {
                text = model.ask(draft.prompt());
            } catch (AiModelException e) {
                if (!e.counted()) {
                    conversations.releaseAnswer(userId, day);
                }
                log.info("AI quick tool {} answered without the model: {}", action.path(), e.getMessage());
                return null;
            } catch (RuntimeException e) {
                conversations.releaseAnswer(userId, day);
                log.info("AI quick tool {} answered without the model: {}", action.path(), e.getMessage());
                return null;
            }
            // Google answered, so the answer counts even if it can't be used.
            try {
                return Objects.requireNonNull(draft.parser().parse(text));
            } catch (AiModelException | RuntimeException e) {
                log.info("AI quick tool {} answered without the model: {}", action.path(), e.getMessage());
                return null;
            }
        }
    }

    // ------------------------------------------------------------------ conversations

    @Transactional(readOnly = true)
    public List<ConversationSummaryDto> conversations(Long userId) {
        users.requireActive(userId);
        List<AiConversation> list = conversations.findTop50ByUserIdOrderByLastMessageAtDescIdDesc(userId);
        Set<Long> events = memberOf(userId, list);
        return list.stream().map(c -> summary(c, events)).toList();
    }

    @Transactional(readOnly = true)
    public ConversationDto conversation(Long userId, Long conversationId) {
        users.requireActive(userId);
        AiConversation conversation = ownConversation(userId, conversationId);
        return new ConversationDto(summary(conversation, memberOf(userId, List.of(conversation))),
                messages.findByConversationIdOrderByIdAsc(conversation.getId()).stream().map(this::dto).toList());
    }

    @Transactional
    public void deleteConversation(Long userId, Long conversationId) {
        users.requireActive(userId);
        if (conversations.deleteOwned(conversationId, userId) == 0) {
            throw ApiException.notFound("Conversation");
        }
    }

    /**
     * Adds a checklist answer's tasks to its event's checklist, once. OWNER and EDITOR only, while
     * the event is open. Tasks already on the checklist are skipped.
     */
    @Transactional
    public ApplyResultDto apply(Long userId, Long messageId) {
        AiMessage message = messages.findOwned(messageId, userId)
                .filter(m -> m.getRole() == Role.ASSISTANT && m.getAction() == AiAction.CREATE_CHECKLIST
                        && m.getResultJson() != null)
                .orElseThrow(() -> ApiException.notFound("Checklist answer"));
        Event event = message.getConversation().getEvent();
        if (event == null) {
            throw ApiException.notFound("Event");
        }
        access.editor(userId, event.getId());
        if (!(read(message.getResultJson()) instanceof ChecklistResult result)) {
            throw ApiException.notFound("Checklist answer");
        }
        Instant now = clock.instant();
        if (messages.markApplied(message.getId(), now) == 0) {
            throw ApiException.conflict("AI_ALREADY_APPLIED", "These tasks are already on your checklist.");
        }
        int added = checklist.addFromAssistant(userId, event.getId(), result.items().stream()
                .map(i -> new AssistantTask(i.title(), i.note(), i.daysBefore(), i.priority(),
                        i.service() == null ? null : i.service().code()))
                .toList());
        return new ApplyResultDto(added, dto(message, result.withAppliedAt(now)));
    }

    /** The message for {@link #apply}, in the customer's language. */
    @Transactional(readOnly = true)
    public String appliedText(Long userId, int added) {
        String language = AiTexts.language(users.requireActive(userId).getPreferredLanguage());
        return switch (added) {
            case 0 -> AiTexts.get(language, "apply.none");
            case 1 -> AiTexts.get(language, "apply.addedOne");
            default -> AiTexts.get(language, "apply.added", added);
        };
    }

    // ------------------------------------------------------------------ saving

    /**
     * Saves a question and its answer: in the given conversation (checked again, under a lock),
     * or in a new one titled after the question. A new one deletes the customer's oldest beyond
     * {@link #MAX_CONVERSATIONS}.
     */
    private ExchangeDto save(Long userId, Long conversationId, Long eventId, String question, AiAction action,
                             String answer, String resultJson, Source source, AiResult result) {
        return writeTx.execute(s -> {
            Instant now = clock.instant();
            AiConversation conversation;
            if (conversationId != null) {
                conversation = conversations.lockByIdAndUserId(conversationId, userId)
                        .orElseThrow(() -> ApiException.notFound("Conversation"));
                if (conversation.getMessageCount() >= MAX_MESSAGES) {
                    throw full();
                }
                if (conversation.getEvent() != null) {
                    access.member(userId, conversation.getEvent().getId());
                }
            } else {
                User user = users.requireActive(userId);
                Event event = eventId == null ? null : access.member(userId, eventId).getEvent();
                conversation = conversations.save(new AiConversation(user, event,
                        AiSanitizer.title(question, AiConversation.TITLE_MAX), now));
            }
            AiMessage q = messages.save(AiMessage.question(conversation, question, action));
            AiMessage a = messages.save(AiMessage.answer(conversation, answer, action, resultJson, source));
            conversation.addExchange(now);
            conversations.flush();
            if (conversationId == null) {
                conversations.deleteBeyondNewest(userId, MAX_CONVERSATIONS);
            }
            // The event was checked above: the customer is one of its members.
            return new ExchangeDto(summary(conversation, null), dto(q), dto(a, result), null);
        });
    }

    private ExchangeDto withStatus(ExchangeDto saved, Long userId) {
        return new ExchangeDto(saved.conversation(), saved.question(), saved.answer(), status(userId));
    }

    // ------------------------------------------------------------------ helpers

    private AiConversation ownConversation(Long userId, Long conversationId) {
        return conversations.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> ApiException.notFound("Conversation"));
    }

    /**
     * The event a message in {@code conversation} is about. A conversation keeps the event it was
     * started with, so another {@code eventId} is refused; a missing one means the conversation's.
     */
    private Long sameEvent(AiConversation conversation, Long eventId) {
        if (conversation.getMessageCount() >= MAX_MESSAGES) {
            throw full();
        }
        Long own = conversation.getEvent() == null ? null : conversation.getEvent().getId();
        if (eventId != null && !eventId.equals(own)) {
            throw ApiException.invalidFields(Map.of("eventId", "This conversation is about another event."));
        }
        return own;
    }

    /** Oldest first. */
    private List<AiPrompt.Turn> history(Long conversationId) {
        List<AiPrompt.Turn> turns = new ArrayList<>();
        for (AiMessage m : messages.findTop10ByConversationIdOrderByIdDesc(conversationId).reversed()) {
            turns.add(new AiPrompt.Turn(m.getRole() == Role.USER, m.getContent()));
        }
        return List.copyOf(turns);
    }

    private String language(Long userId, String requested) {
        return AiTexts.language(requested != null ? requested : users.requireActive(userId).getPreferredLanguage());
    }

    private boolean modelReady() {
        return dailyLimit() > 0 && model.availability() == GeminiModel.Availability.READY;
    }

    private int dailyLimit() {
        AiDailyLimit override = dailyLimitOverride.getIfAvailable();
        return override != null ? override.perUser() : properties.dailyLimit();
    }

    private LocalDate today() {
        return IndiaTime.today(clock);
    }

    /** The events of {@code list} the customer is still an accepted member of. */
    private Set<Long> memberOf(Long userId, List<AiConversation> list) {
        List<Long> eventIds = list.stream().map(AiConversation::getEvent).filter(Objects::nonNull)
                .map(Event::getId).distinct().toList();
        return eventIds.isEmpty() ? Set.of() : conversations.acceptedEventIds(userId, eventIds);
    }

    /**
     * The conversation's event shows only while the customer is still a member of it
     * ({@code memberOf}; null when that was just checked): someone who left or was removed keeps
     * the conversation but no longer sees the event's title as it is now.
     */
    private static ConversationSummaryDto summary(AiConversation c, Set<Long> memberOf) {
        Event e = c.getEvent();
        EventRefDto event = e == null || (memberOf != null && !memberOf.contains(e.getId())) ? null
                : new EventRefDto(e.getId(), e.getTitle());
        return new ConversationSummaryDto(c.getId(), c.getTitle(), event, c.getMessageCount(), c.getLastMessageAt());
    }

    private MessageDto dto(AiMessage m) {
        AiResult result = m.getResultJson() == null ? null : read(m.getResultJson());
        if (result instanceof ChecklistResult checklistResult) {
            result = checklistResult.withAppliedAt(m.getAppliedAt());
        }
        return dto(m, result);
    }

    private static MessageDto dto(AiMessage m, AiResult result) {
        return new MessageDto(m.getId(), m.getRole(), m.getContent(), m.getAction(), result, m.getSource(),
                m.getCreatedAt());
    }

    private String write(AiResult result) {
        return json.writerFor(AiResult.class).writeValueAsString(result);
    }

    /** Null when a saved result can no longer be read (its shape changed); the text still shows. */
    private AiResult read(String resultJson) {
        try {
            return json.readValue(resultJson, AiResult.class);
        } catch (RuntimeException e) {
            log.warn("A saved AI result could not be read: {}", e.getMessage());
            return null;
        }
    }

    // ------------------------------------------------------------------ errors

    /** A 429 or 503 that says when to try again; AiController puts it in the Retry-After header. */
    public static final class RetryLater extends ApiException {

        private final long seconds;

        RetryLater(HttpStatus status, String code, String message, long seconds) {
            super(status, code, message);
            this.seconds = seconds;
        }

        public long seconds() {
            return seconds;
        }
    }

    private RetryLater quotaUsed(Instant until) {
        long seconds = Math.max(1, Duration.between(clock.instant(), until).toSeconds());
        return new RetryLater(HttpStatus.TOO_MANY_REQUESTS, "AI_QUOTA_EXCEEDED",
                "You've used today's AI answers. The quick tools still work.", seconds);
    }

    /** The chat answer to a model call that failed. */
    private ApiException failed(AiModelException e) {
        return switch (e.kind()) {
            case QUOTA -> quotaUsed(clock.instant().plus(e.retryAfter() == null ? Duration.ofMinutes(1)
                    : e.retryAfter()));
            case UNAVAILABLE -> unavailable();
            case TIMEOUT -> new ApiException(HttpStatus.GATEWAY_TIMEOUT, "AI_TIMEOUT",
                    "The AI took too long to answer. Please try again.");
            case BAD_RESPONSE -> new ApiException(HttpStatus.BAD_GATEWAY, "AI_BAD_RESPONSE",
                    "The AI's answer couldn't be used. Please try again.");
        };
    }

    private RetryLater unavailable() {
        return new RetryLater(HttpStatus.SERVICE_UNAVAILABLE, "AI_UNAVAILABLE",
                "The AI can't be reached right now. Please try again in a few minutes.",
                Math.max(1, properties.coolDown().toSeconds()));
    }

    private static ApiException full() {
        return ApiException.conflict("AI_CONVERSATION_FULL",
                "This conversation is full. Start a new one to keep going.");
    }
}
