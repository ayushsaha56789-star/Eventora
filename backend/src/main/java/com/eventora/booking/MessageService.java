package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.MessageDto;
import com.eventora.booking.BookingSupport.Actor;
import com.eventora.common.exception.ApiException;
import com.eventora.message.Message;
import com.eventora.message.MessageRepository;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationType;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Messages between the customer and the vendor of one booking. */
@Service
@RequiredArgsConstructor
@Transactional
public class MessageService {

    /**
     * Messages each side (the customer, the vendor) can send in one booking. Counted per side, so one
     * side can't use up the other's.
     */
    public static final int MAX_MESSAGES_PER_SIDE = 500;
    /** The thread shows the latest messages, oldest first. */
    public static final int THREAD_SIZE = 200;

    private final BookingSupport support;
    private final MessageRepository messages;
    private final NotificationService notifications;
    private final Clock clock;

    /** The thread, oldest first. Reading it marks the other party's messages and their notification as read. */
    public List<MessageDto> list(AuthUser auth, Long bookingId) {
        Actor actor = support.actor(auth);
        Booking b = support.load(actor, bookingId);
        messages.markRead(b.getId(), actor.user().getId(), clock.instant());
        notifications.markReadForBooking(actor.user().getId(), b.getId(), NotificationType.MESSAGE_RECEIVED);
        List<Message> latest = new ArrayList<>(messages.findLatest(b.getId(), Limit.of(THREAD_SIZE)));
        Collections.reverse(latest);
        return latest.stream().map(m -> MessageDto.from(m, b, actor)).toList();
    }

    public MessageDto send(AuthUser auth, Long bookingId, String text) {
        Actor actor = support.actor(auth);
        // Locked, so two messages sent at once are counted one after the other.
        Booking b = support.loadForUpdate(actor, bookingId);
        String body = text == null ? "" : text.strip();
        if (body.isEmpty()) {
            throw ApiException.invalidFields(Map.of("body", "Write a message first."));
        }
        if (messages.countByBookingIdAndSenderId(b.getId(), actor.user().getId()) >= MAX_MESSAGES_PER_SIDE) {
            throw ApiException.conflict("MESSAGES_SENT_LIMIT", "You have sent " + MAX_MESSAGES_PER_SIDE
                    + " messages in this booking, the most each side can send.");
        }
        Message m = messages.save(new Message(b, actor.user(), body));
        // One unread notification per booking at a time, so a burst of messages does not flood the bell.
        support.notifyOtherCollapsed(b, actor, NotificationType.MESSAGE_RECEIVED, NotificationMessage.of("message.received")
                .text("ref", b.getBookingRef()).text("who", BookingSupport.who(b, actor))
                .text("message", BookingSupport.truncate(body, 140)));
        return MessageDto.from(m, b, actor);
    }
}
