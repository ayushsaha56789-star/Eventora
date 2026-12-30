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
 * a second one saves the question and its answer. A model answer is counted against the customer's
 * daily limit before the call and given back when the model sent nothing usable.
 */
@Service
public class AiService {

    private static final Logger log = LoggerFactory.getLogger(AiService.class);

    /** Questions and answers in one conversation (50 exchanges). */
    static final int MAX_MESSAGES = 100;
    /** Earlier messages sent with a chat question. */
    static final int HISTORY = 10;

    private static final List<AiAction> ALL_ACTIONS = List.of(AiAction.values());

    private final AiProperties properties;
    private final ObjectProvider<AiDailyLimit> dailyLimitOverride;
    private final GeminiModel model;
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
                     AiTools tools, AiConversationRepository conversations, AiMessageRepository messages,
                     EventAccess access, UserService users, ChecklistService checklist, JsonMapper json, Clock clock,
                     PlatformTransactionManager transactions) {
        this.properties = properties;
        this.dailyLimitOverride = dailyLimitOverride;
        this.model = model;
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
        if (conversations.reserveAnswer(userId, day, limit) == 0) {
            throw quotaUsed(IndiaTime.startOfDay(day.plusDays(1)));
        }
        String reply;
        try {
            reply = tools.reply(model.ask(tools.chat(ctx.facts(), ctx.history(), request.message(), ctx.language())));
        } catch (AiModelException e) {
            conversations.releaseAnswer(userId, day);
            throw switch (e.kind()) {
                case QUOTA -> quotaUsed(clock.instant().plus(e.retryAfter() == null ? Duration.ofMinutes(1)
                        : e.retryAfter()));
                case UNAVAILABLE -> unavailable();
                case BAD_RESPONSE -> new ApiException(HttpStatus.BAD_GATEWAY, "AI_BAD_RESPONSE",
                        "The AI's answer couldn't be used. Please try again.");
            };
        } catch (RuntimeException e) {
            conversations.releaseAnswer(userId, day);
            throw e;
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
            LocalDate day = today();
            if (conversations.reserveAnswer(userId, day, dailyLimit()) == 1) {
                try {
                    result = Objects.requireNonNull(draft.parser().parse(model.ask(draft.prompt())));
                    source = Source.AI;
                } catch (AiModelException | RuntimeException e) {
                    conversations.releaseAnswer(userId, day);
                    log.info("AI quick tool {} answered without the model: {}", action.path(), e.getMessage());
                }
            }
        }

        ExchangeDto saved = save(userId, request.conversationId(), request.eventId(), ctx.content(), action,
                draft.content(), write(result), source, result);
        return withStatus(saved, userId);
    }

    // ------------------------------------------------------------------ conversations

    @Transactional(readOnly = true)
    public List<ConversationSummaryDto> conversations(Long userId) {
        return conversations.findTop50ByUserIdOrderByLastMessageAtDescIdDesc(userId).stream()
                .map(AiService::summary)
                .toList();
    }

    @Transactional(readOnly = true)
    public ConversationDto conversation(Long userId, Long conversationId) {
        AiConversation conversation = ownConversation(userId, conversationId);
        return new ConversationDto(summary(conversation),
                messages.findByConversationIdOrderByIdAsc(conversation.getId()).stream().map(this::dto).toList());
    }

    @Transactional
    public void deleteConversation(Long userId, Long conversationId) {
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
     * or in a new one titled after the question.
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
            return new ExchangeDto(summary(conversation), dto(q), dto(a, result), null);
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

    private static ConversationSummaryDto summary(AiConversation c) {
        Event e = c.getEvent();
        return new ConversationSummaryDto(c.getId(), c.getTitle(), e == null ? null : new EventRefDto(e.getId(),
                e.getTitle()), c.getMessageCount(), c.getLastMessageAt());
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
