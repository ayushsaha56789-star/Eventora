package com.eventora.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * An in-app notification, also emailed when the server sends emails (see {@link EmailState}). Never
 * sent by SMS or WhatsApp.
 *
 * <p>{@code messageKey} and {@code messageArgs} say what it means (see {@link NotificationMessage}), so
 * it can be shown in the reader's language. {@code title} and {@code body} hold the English text,
 * shown for notifications from before message codes existed.
 */
@Getter
@Setter
@Entity
@Table(name = "notifications")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Notification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private NotificationType type;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(length = 500)
    private String body;

    /** An app route such as {@code /app/bookings/12}, never an external URL. */
    @Column(length = 300)
    private String link;

    @Column(name = "booking_id")
    private Long bookingId;

    /** A key in i18n/notifications.properties (without .title or .body), or null for older notifications. */
    @Column(name = "message_key", length = 80)
    private String messageKey;

    /** The values for {@code messageKey}, each as "kind:name=value". */
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "message_args", nullable = false, columnDefinition = "text[]")
    private List<String> messageArgs = new ArrayList<>();

    @Column(name = "read_at")
    private Instant readAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** Null when it is not to be emailed. Changed only by notification/email/EmailOutbox. */
    @Enumerated(EnumType.STRING)
    @Column(name = "email_state", length = 10)
    private EmailState emailState;

    @Column(name = "email_attempts", nullable = false)
    private int emailAttempts;

    @Column(name = "email_next_at")
    private Instant emailNextAt;

    @Column(name = "emailed_at")
    private Instant emailedAt;

    public Notification(Long userId, NotificationType type, String title, String body, String link, Long bookingId) {
        this.userId = userId;
        this.type = type;
        this.title = title;
        this.body = body;
        this.link = link;
        this.bookingId = bookingId;
    }

    /** To be emailed from {@code now} on. */
    public void queueEmail(Instant now) {
        emailState = EmailState.PENDING;
        emailNextAt = now;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }
}
