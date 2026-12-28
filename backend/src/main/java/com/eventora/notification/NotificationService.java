package com.eventora.notification;

import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.config.EmailProperties;
import com.eventora.user.UserService;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * In-app notifications. They are written in the same transaction as the change they describe, and
 * queued for email there when the server sends emails (notification/email/EmailOutbox sends them).
 *
 * <p>Notifications sent with a {@link NotificationMessage} are shown in the reader's language: the
 * text is put together when they are read ({@link NotificationTexts}). Those sent as plain text are
 * shown as written.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class NotificationService {

    private final NotificationRepository notifications;
    private final UserService users;
    private final Clock clock;
    private final EmailProperties email;

    public record NotificationDto(Long id, NotificationType type, String title, String body, String link,
                                  Long bookingId, boolean read, Instant createdAt) {
        /** In {@code locale} when the notification has a message code, otherwise as stored. */
        static NotificationDto from(Notification n, Locale locale) {
            NotificationTexts.Text text = NotificationTexts.render(n.getMessageKey(), n.getMessageArgs(), locale)
                    .orElseGet(() -> new NotificationTexts.Text(n.getTitle(), n.getBody()));
            return new NotificationDto(n.getId(), n.getType(), cut(text.title(), 160), cut(text.body(), 500),
                    n.getLink(), n.getBookingId(), n.getReadAt() != null, n.getCreatedAt());
        }
    }

    public record UnreadCountDto(long count) {}

    public record MarkedReadDto(int updated) {}

    public void send(Long userId, NotificationType type, String title, String body, String link, Long bookingId) {
        save(new Notification(userId, type, cut(title, 160), cut(body, 500), cut(link, 300), bookingId));
    }

    /** Like {@link #send}, but skipped while the user still has an unread one of this type for the booking. */
    public void sendCollapsed(Long userId, NotificationType type, String title, String body, String link,
                              Long bookingId) {
        if (!notifications.existsByUserIdAndBookingIdAndTypeAndReadAtIsNull(userId, bookingId, type)) {
            send(userId, type, title, body, link, bookingId);
        }
    }

    /**
     * Sends a notification shown in the reader's language. The English text is stored as well.
     *
     * @throws IllegalStateException if the message code is unknown or a value it needs is missing
     */
    public void send(Long userId, NotificationType type, NotificationMessage message, String link, Long bookingId) {
        NotificationTexts.Text english = NotificationTexts.render(message.key(), message.args(), Locale.ROOT)
                .orElseThrow(() -> new IllegalStateException(
                        "Notification text " + message.key() + " is unknown or misses a value"));
        Notification n = new Notification(userId, type, cut(english.title(), 160), cut(english.body(), 500),
                cut(link, 300), bookingId);
        n.setMessageKey(message.key());
        n.setMessageArgs(message.args());
        save(n);
    }

    /** Like {@link #send(Long, NotificationType, NotificationMessage, String, Long)}, collapsed as {@link #sendCollapsed}. */
    public void sendCollapsed(Long userId, NotificationType type, NotificationMessage message, String link,
                              Long bookingId) {
        if (!notifications.existsByUserIdAndBookingIdAndTypeAndReadAtIsNull(userId, bookingId, type)) {
            send(userId, type, message, link, bookingId);
        }
    }

    /**
     * For notifications not about a booking: skipped while the user still has an unread one of
     * this type with the same link (for example many RSVP replies to one guest list).
     */
    public void sendCollapsedByLink(Long userId, NotificationType type, NotificationMessage message, String link) {
        if (!notifications.existsByUserIdAndTypeAndLinkAndReadAtIsNull(userId, type, cut(link, 300))) {
            send(userId, type, message, link, null);
        }
    }

    public void markReadForBooking(Long userId, Long bookingId, NotificationType type) {
        notifications.markReadForBooking(userId, bookingId, type, clock.instant());
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationDto> list(Long userId, int page, int size, Locale locale) {
        users.requireActive(userId);
        PageRequest request = PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        return PageResponse.of(notifications.findByUserId(userId, request), n -> NotificationDto.from(n, locale));
    }

    @Transactional(readOnly = true)
    public UnreadCountDto unreadCount(Long userId) {
        users.requireActive(userId);
        return new UnreadCountDto(notifications.countByUserIdAndReadAtIsNull(userId));
    }

    public NotificationDto markRead(Long userId, Long id, Locale locale) {
        users.requireActive(userId);
        Notification n = notifications.findByIdAndUserId(id, userId)
                .orElseThrow(() -> ApiException.notFound("Notification"));
        if (n.getReadAt() == null) {
            n.setReadAt(clock.instant());
        }
        return NotificationDto.from(n, locale);
    }

    public MarkedReadDto markAllRead(Long userId) {
        users.requireActive(userId);
        return new MarkedReadDto(notifications.markAllRead(userId, clock.instant()));
    }

    /** Saves it, queued for email when the server sends emails. */
    private void save(Notification n) {
        if (email.enabled()) {
            n.queueEmail(clock.instant());
        }
        notifications.save(n);
    }

    private static String cut(String value, int max) {
        if (value == null || value.length() <= max) {
            return value;
        }
        return value.substring(0, max - 1) + "…";
    }
}
