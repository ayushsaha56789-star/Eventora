package com.eventora.ai;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A customer's conversation with the assistant, about one of their events or about nothing in
 * particular. It belongs to the customer alone, even when the event is shared with a team.
 */
@Getter
@Entity
@Table(name = "ai_conversations")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AiConversation extends BaseEntity {

    public static final int TITLE_MAX = 80;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false)
    private User user;

    /** Null when the conversation is about no event, or the event was deleted. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "event_id", updatable = false)
    private Event event;

    @Column(nullable = false, length = TITLE_MAX)
    private String title;

    @Column(name = "message_count", nullable = false)
    private int messageCount;

    @Column(name = "last_message_at", nullable = false)
    private Instant lastMessageAt;

    public AiConversation(User user, Event event, String title, Instant now) {
        this.user = user;
        this.event = event;
        this.title = title;
        this.lastMessageAt = now;
    }

    /** Counts a question and its answer. */
    void addExchange(Instant now) {
        messageCount += 2;
        lastMessageAt = now;
    }
}
