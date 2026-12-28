package com.eventora.event;

import com.eventora.common.exception.ApiException;
import com.eventora.user.UserService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.EnumSet;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Access checks for the planning tools of an event (budget, checklist, guests, invitation).
 * Every accepted member can read them; OWNER and EDITOR can change them while the event is still
 * being planned or is confirmed. Anyone who is not a member gets 404, so event ids do not leak.
 */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class EventAccess {

    private static final EnumSet<EventStatus> CLOSED = EnumSet.of(EventStatus.CANCELLED, EventStatus.COMPLETED);

    private final EventMemberRepository members;
    private final UserService users;
    private final EntityManager entityManager;

    /** The user's membership of the event, for reading. */
    public EventMember member(Long userId, Long eventId) {
        users.requireActive(userId);
        return members.findByEventAndUser(eventId, userId, MemberStatus.ACCEPTED)
                .orElseThrow(() -> ApiException.notFound("Event"));
    }

    /** The user's membership, if they may change the event's plans. */
    public EventMember editor(Long userId, Long eventId) {
        EventMember member = member(userId, eventId);
        if (!member.getRole().canEdit()) {
            throw ApiException.forbidden("EVENT_READ_ONLY", "You can view this event but not change it.");
        }
        requireOpen(member.getEvent());
        return member;
    }

    /**
     * Locks the event's row until the transaction ends and reloads it. Changes that check a limit
     * or a status before adding rows (members, the shortlist) take this lock first, so two of them
     * on the same event run one after the other and the second sees the first.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lock(Event event) {
        entityManager.refresh(event, LockModeType.PESSIMISTIC_WRITE);
    }

    /** False once the event is cancelled or completed. */
    public static boolean isOpen(Event event) {
        return !CLOSED.contains(event.getStatus());
    }

    /** True if the member may change the event's plans now. */
    public static boolean canEdit(EventMember member) {
        return member.getRole().canEdit() && isOpen(member.getEvent());
    }

    /** Plans can't change once the event is cancelled or completed. */
    public static void requireOpen(Event event) {
        if (!isOpen(event)) {
            throw ApiException.conflict("EVENT_CLOSED", "This event is "
                    + event.getStatus().name().toLowerCase(Locale.ROOT) + " and its plans can no longer be changed.");
        }
    }
}
