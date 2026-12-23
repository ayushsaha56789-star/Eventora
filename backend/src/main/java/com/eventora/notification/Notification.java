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
 * An in-app notification. Free: nothing is sent by email, SMS or WhatsApp.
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

    public Notification(Long userId, NotificationType type, String title, String body, String link, Long bookingId) {
        this.userId = userId;
        this.type = type;
        this.title = title;
        this.body = body;
        this.link = link;
        this.bookingId = bookingId;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }
}
