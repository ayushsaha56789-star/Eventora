package com.eventora.ai;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One message in a conversation: the customer's question (USER), or the answer (ASSISTANT),
 * written by the model (AI) or by Eventora's own rules (FALLBACK). A quick tool's answer keeps its
 * structured result as JSON text (see {@link AiResults}).
 */
@Getter
@Entity
@Table(name = "ai_messages")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AiMessage extends BaseEntity {

    public static final int CONTENT_MAX = 4000;

    public enum Role { USER, ASSISTANT }

    public enum Source { AI, FALLBACK }

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "conversation_id", nullable = false, updatable = false)
    private AiConversation conversation;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10, updatable = false)
    private Role role;

    @Column(nullable = false, updatable = false, columnDefinition = "TEXT")
    private String content;

    @Enumerated(EnumType.STRING)
    @Column(length = 20, updatable = false)
    private AiAction action;

    @Column(name = "result_json", updatable = false, columnDefinition = "TEXT")
    private String resultJson;

    @Enumerated(EnumType.STRING)
    @Column(length = 10, updatable = false)
    private Source source;

    /** When a checklist answer was added to the event's checklist (see AiMessageRepository.markApplied). */
    @Column(name = "applied_at")
    private Instant appliedAt;

    private AiMessage(AiConversation conversation, Role role, String content, AiAction action, String resultJson,
                      Source source) {
        this.conversation = conversation;
        this.role = role;
        this.content = content;
        this.action = action;
        this.resultJson = resultJson;
        this.source = source;
    }

    static AiMessage question(AiConversation conversation, String content, AiAction action) {
        return new AiMessage(conversation, Role.USER, content, action, null, null);
    }

    static AiMessage answer(AiConversation conversation, String content, AiAction action, String resultJson,
                            Source source) {
        return new AiMessage(conversation, Role.ASSISTANT, content, action, resultJson, source);
    }
}
