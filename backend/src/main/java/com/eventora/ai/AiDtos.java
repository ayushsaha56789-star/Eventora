package com.eventora.ai;

import com.eventora.ai.AiMessage.Role;
import com.eventora.ai.AiMessage.Source;
import com.eventora.ai.AiResults.AiResult;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

/** Request and response shapes of the AI assistant ({@code /api/ai}). */
public final class AiDtos {

    public static final int MESSAGE_MAX = 1000;
    public static final int NOTE_MAX = 300;

    private AiDtos() {
    }

    /**
     * READY: the model can be used. NOT_CONFIGURED: no key on the server (or a daily limit of 0).
     * QUOTA_USED: the customer's answers for today are used up, or Google's limit is reached, until
     * {@code resetsAt}. UNAVAILABLE: the model could not be reached just now.
     */
    public enum AiState { READY, NOT_CONFIGURED, QUOTA_USED, UNAVAILABLE }

    // ------------------------------------------------------------------ requests

    /** {@code language} null answers in the customer's own language. */
    public record ChatRequest(
            @NotBlank @Size(max = MESSAGE_MAX) String message,
            @Positive Long eventId,
            @Positive Long conversationId,
            @Pattern(regexp = "en|hi") String language) {
    }

    public record ActionRequest(
            @NotNull @Positive Long eventId,
            @Positive Long conversationId,
            @Size(max = NOTE_MAX) String note,
            @Pattern(regexp = "en|hi") String language) {
    }

    // ------------------------------------------------------------------ responses

    /**
     * {@code availableActions} is every quick tool: each has a built-in answer without the model.
     * {@code dailyLimit}, {@code remainingToday} and {@code resetsAt} are null without the model.
     */
    public record StatusDto(AiState state, boolean chatEnabled, List<AiAction> availableActions, Integer dailyLimit,
                            Integer remainingToday, Instant resetsAt) {
    }

    /** {@code source} is null for the customer's messages. */
    public record MessageDto(Long id, Role role, String content, AiAction action, AiResult result, Source source,
                             Instant createdAt) {
    }

    public record EventRefDto(Long id, String title) {
    }

    /** {@code event} is null for a conversation about no event, or whose event was deleted. */
    public record ConversationSummaryDto(Long id, String title, EventRefDto event, int messageCount,
                                         Instant lastMessageAt) {
    }

    public record ConversationDto(ConversationSummaryDto conversation, List<MessageDto> messages) {
    }

    /** A question and its answer, with the customer's quota after them. */
    public record ExchangeDto(ConversationSummaryDto conversation, MessageDto question, MessageDto answer,
                              StatusDto status) {
    }

    public record ApplyResultDto(int added, MessageDto message) {
    }
}
