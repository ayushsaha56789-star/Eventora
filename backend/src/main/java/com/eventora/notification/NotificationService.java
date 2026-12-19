package com.eventora.notification;

import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.user.UserService;
import java.time.Clock;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** In-app notifications. They are written in the same transaction as the change they describe. */
@Service
@RequiredArgsConstructor
@Transactional
public class NotificationService {

    private final NotificationRepository notifications;
    private final UserService users;
    private final Clock clock;

    public record NotificationDto(Long id, NotificationType type, String title, String body, String link,
                                  Long bookingId, boolean read, Instant createdAt) {
        static NotificationDto from(Notification n) {
            return new NotificationDto(n.getId(), n.getType(), n.getTitle(), n.getBody(), n.getLink(),
                    n.getBookingId(), n.getReadAt() != null, n.getCreatedAt());
        }
    }

    public record UnreadCountDto(long count) {}

    public record MarkedReadDto(int updated) {}

    public void send(Long userId, NotificationType type, String title, String body, String link, Long bookingId) {
        notifications.save(new Notification(userId, type, cut(title, 160), cut(body, 500), cut(link, 300), bookingId));
    }

    /** Like {@link #send}, but skipped while the user still has an unread one of this type for the booking. */
    public void sendCollapsed(Long userId, NotificationType type, String title, String body, String link,
                              Long bookingId) {
        if (!notifications.existsByUserIdAndBookingIdAndTypeAndReadAtIsNull(userId, bookingId, type)) {
            send(userId, type, title, body, link, bookingId);
        }
    }

    public void markReadForBooking(Long userId, Long bookingId, NotificationType type) {
        notifications.markReadForBooking(userId, bookingId, type, clock.instant());
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationDto> list(Long userId, int page, int size) {
        users.requireActive(userId);
        PageRequest request = PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        return PageResponse.of(notifications.findByUserId(userId, request), NotificationDto::from);
    }

    @Transactional(readOnly = true)
    public UnreadCountDto unreadCount(Long userId) {
        users.requireActive(userId);
        return new UnreadCountDto(notifications.countByUserIdAndReadAtIsNull(userId));
    }

    public NotificationDto markRead(Long userId, Long id) {
        users.requireActive(userId);
        Notification n = notifications.findByIdAndUserId(id, userId)
                .orElseThrow(() -> ApiException.notFound("Notification"));
        if (n.getReadAt() == null) {
            n.setReadAt(clock.instant());
        }
        return NotificationDto.from(n);
    }

    public MarkedReadDto markAllRead(Long userId) {
        users.requireActive(userId);
        return new MarkedReadDto(notifications.markAllRead(userId, clock.instant()));
    }

    private static String cut(String value, int max) {
        if (value == null || value.length() <= max) {
            return value;
        }
        return value.substring(0, max - 1) + "…";
    }
}
