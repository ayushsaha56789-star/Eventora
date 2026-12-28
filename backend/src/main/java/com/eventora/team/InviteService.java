package com.eventora.team;

import com.eventora.common.exception.ApiException;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.event.EventDtos.EventTypeDto;
import com.eventora.event.EventMember;
import com.eventora.event.EventMemberRepository;
import com.eventora.event.MemberStatus;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationType;
import com.eventora.team.TeamDtos.ClosedReason;
import com.eventora.team.TeamDtos.InviteAcceptedDto;
import com.eventora.team.TeamDtos.InviteEventDto;
import com.eventora.team.TeamDtos.InvitePreviewDto;
import com.eventora.user.User;
import com.eventora.user.UserService;
import java.time.Clock;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The private invitation link, from the invited person's side. Anyone with the link can see what
 * it is for and decline it; accepting needs a customer account with the invited email address.
 * The link is looked up by the SHA-256 of its code. Answers lock the invitation's row, so an
 * answer and the owner's changes to it run one after the other.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class InviteService {

    private final EventMemberRepository members;
    private final UserService users;
    private final NotificationService notifications;
    private final Clock clock;

    @Transactional(readOnly = true)
    public InvitePreviewDto preview(String token) {
        return preview(members.findByInviteTokenHash(hashOf(token)).orElseThrow(InviteService::notFound));
    }

    public InviteAcceptedDto accept(Long userId, String token) {
        User user = users.requireActive(userId);
        EventMember invitation = lock(token);
        requireOpen(invitation);
        if (!user.getEmail().equalsIgnoreCase(invitation.getInviteEmail())) {
            throw ApiException.forbidden("INVITE_EMAIL_MISMATCH",
                    "This invitation is for a different email address. Sign in with the invited account.");
        }
        Event event = invitation.getEvent();
        if (members.existsByEventIdAndUserId(event.getId(), userId)) {
            throw TeamService.memberExists();
        }
        invitation.accept(user, clock.instant());
        members.saveAndFlush(invitation);
        notifications.send(event.getOwner().getId(), NotificationType.MEMBER_JOINED,
                NotificationMessage.of("team.joined").text("name", user.getFullName()).text("event", event.getTitle()),
                TeamService.teamLink(event), null);
        return new InviteAcceptedDto(event.getId(), invitation.getRole());
    }

    /** Declining needs no account: the link is the key. The owner is told. */
    public InvitePreviewDto decline(String token) {
        EventMember invitation = lock(token);
        requireOpen(invitation);
        invitation.decline(clock.instant());
        members.saveAndFlush(invitation);
        Event event = invitation.getEvent();
        notifications.send(event.getOwner().getId(), NotificationType.INVITE_DECLINED,
                NotificationMessage.of("team.declined").text("email", invitation.getInviteEmail())
                        .text("event", event.getTitle()),
                TeamService.teamLink(event), null);
        return preview(invitation);
    }

    // ------------------------------------------------------------------ helpers

    private EventMember lock(String token) {
        return members.lockByInviteTokenHash(hashOf(token)).orElseThrow(InviteService::notFound);
    }

    /** A malformed code finds nothing, without a database lookup. */
    private static String hashOf(String token) {
        if (!InviteTokens.wellFormed(token)) {
            throw notFound();
        }
        return InviteTokens.hash(token);
    }

    private static ApiException notFound() {
        return ApiException.notFound("Invitation");
    }

    private void requireOpen(EventMember invitation) {
        ClosedReason closed = closedReason(invitation, clock.instant());
        if (closed != null) {
            throw ApiException.conflict("INVITE_CLOSED", switch (closed) {
                case ACCEPTED -> "This invitation has already been accepted.";
                case DECLINED -> "This invitation was declined.";
                case EVENT_CLOSED -> "This event is no longer being planned.";
                case EXPIRED -> "This invitation has expired. Ask the organiser for a new link.";
            });
        }
    }

    /** Why the invitation can't be answered any more, or null while it is open. */
    static ClosedReason closedReason(EventMember invitation, Instant now) {
        if (invitation.getStatus() == MemberStatus.ACCEPTED) {
            return ClosedReason.ACCEPTED;
        }
        if (invitation.getStatus() == MemberStatus.DECLINED) {
            return ClosedReason.DECLINED;
        }
        if (!EventAccess.isOpen(invitation.getEvent())) {
            return ClosedReason.EVENT_CLOSED;
        }
        if (!now.isBefore(invitation.getInviteExpiresAt())) {
            return ClosedReason.EXPIRED;
        }
        return null;
    }

    private InvitePreviewDto preview(EventMember invitation) {
        Event e = invitation.getEvent();
        ClosedReason closed = closedReason(invitation, clock.instant());
        InviteEventDto event = new InviteEventDto(e.getTitle(), EventTypeDto.from(e.getEventCategory()),
                e.getCustomCategoryName(), e.getEventDate(), e.getCity(), e.isDemo());
        return new InvitePreviewDto(event, e.getOwner().getFullName(), invitation.getRole(),
                mask(invitation.getInviteEmail()), invitation.getStatus(), closed == null, closed,
                invitation.getStatus() == MemberStatus.INVITED ? invitation.getInviteExpiresAt() : null);
    }

    /**
     * Enough of the address for the person to know which account to use, without the link giving
     * it away: {@code asha@example.com} becomes {@code as***@example.com}, {@code al@x.in} {@code a***@x.in}.
     */
    static String mask(String email) {
        int at = email.lastIndexOf('@');
        if (at <= 0) {
            return "***";
        }
        int shown = at > 2 ? 2 : 1;
        return email.substring(0, shown) + "***" + email.substring(at);
    }
}
