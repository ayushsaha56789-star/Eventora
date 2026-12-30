package com.eventora.guest;

import com.eventora.calendar.CalendarService;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.Event;
import com.eventora.event.EventStatus;
import com.eventora.guest.GuestDtos.ClosedReason;
import com.eventora.guest.GuestDtos.InvitationDto;
import com.eventora.guest.GuestDtos.RsvpEventDto;
import com.eventora.guest.GuestDtos.RsvpInvitationDto;
import com.eventora.guest.GuestDtos.RsvpPageDto;
import com.eventora.guest.GuestDtos.RsvpRequest;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationType;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The public RSVP page, reached with a guest's private link and no login. A guest sees only their
 * own name and party, the invitation and when and in which city the event is; never ids, the
 * address book, the budget or bookings. A link that is malformed, unknown or replaced gives 404.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class RsvpService {

    private final GuestRepository guests;
    private final InvitationRepository invitations;
    private final CalendarService calendar;
    private final NotificationService notifications;
    private final Clock clock;

    @Transactional(readOnly = true)
    public RsvpPageDto view(String token) {
        Guest guest = find(token);
        return page(guest, invitation(guest.getEvent()));
    }

    /**
     * Saves the guest's reply; they may change it until replies close. The host gets one unread
     * notification for new replies until they read it.
     */
    public RsvpPageDto reply(String token, RsvpRequest request) {
        Guest guest = find(token);
        Event event = guest.getEvent();
        RsvpInvitationDto invitation = invitation(event);
        ClosedReason closed = closedReason(event, invitation.rsvpDeadline(), IndiaTime.today(clock));
        if (closed != null) {
            throw ApiException.conflict("RSVP_CLOSED", closedMessage(closed));
        }
        if (request.response() == RsvpResponse.PENDING) {
            throw ApiException.invalidFields(Map.of("response", "Choose whether you will come."));
        }
        Integer attendees = GuestService.attendees(request.response(), request.attendeeCount(), guest.getPartySize());
        Dietary dietary = invitation.collectDietary() ? request.dietary() : null;
        guest.reply(request.response(), attendees, dietary, GuestService.text(request.note()), clock.instant());
        guests.saveAndFlush(guest);
        notifications.sendCollapsedByLink(event.getOwner().getId(), NotificationType.RSVP_RECEIVED,
                NotificationMessage.of("rsvp.received").text("event", event.getTitle()), guestListLink(event.getId()));
        return page(guest, invitation);
    }

    /** The event as a calendar file, described only by the invitation. */
    @Transactional(readOnly = true)
    public String calendarFile(String token, String language) {
        Guest guest = find(token);
        Event event = guest.getEvent();
        RsvpInvitationDto i = invitation(event);
        return calendar.invitationCalendar(event,
                new CalendarService.Invite(i.title(), i.hostNames(), i.message(), i.dressCode(), i.venueText()),
                language, RsvpTokens.calendarUid(token));
    }

    public static String guestListLink(Long eventId) {
        return "/app/events/" + eventId + "/guests";
    }

    /**
     * Why replies are closed, or null while open. The deadline day itself is still open; so is the
     * event day, until the host marks the event completed.
     */
    static ClosedReason closedReason(Event event, LocalDate deadline, LocalDate today) {
        if (event.getStatus() == EventStatus.CANCELLED) {
            return ClosedReason.EVENT_CANCELLED;
        }
        if (event.getStatus() == EventStatus.COMPLETED) {
            return ClosedReason.EVENT_COMPLETED;
        }
        if (event.getEventDate().isBefore(today)) {
            return ClosedReason.EVENT_PAST;
        }
        if (deadline != null && deadline.isBefore(today)) {
            return ClosedReason.DEADLINE_PASSED;
        }
        return null;
    }

    private static String closedMessage(ClosedReason reason) {
        return switch (reason) {
            case EVENT_CANCELLED -> "This event has been cancelled, so replies are closed.";
            case EVENT_COMPLETED, EVENT_PAST -> "This event has already taken place, so replies are closed.";
            case DEADLINE_PASSED -> "The date to reply has passed. Please contact your host directly.";
        };
    }

    private Guest find(String token) {
        if (!RsvpTokens.wellFormed(token)) {
            throw notFound();
        }
        return guests.findByRsvpToken(token).orElseThrow(RsvpService::notFound);
    }

    private static ApiException notFound() {
        return ApiException.notFound("This invitation link");
    }

    /** The saved invitation, or the same defaults the host sees before saving one. */
    private RsvpInvitationDto invitation(Event event) {
        InvitationDto i = invitations.findByEventId(event.getId()).map(GuestService::dto)
                .orElseGet(() -> GuestService.defaults(event));
        return new RsvpInvitationDto(i.templateCode(), i.title(), i.hostNames(), i.message(), i.venueText(),
                i.dressCode(), i.rsvpDeadline(), i.collectDietary());
    }

    private RsvpPageDto page(Guest guest, RsvpInvitationDto invitation) {
        Event event = guest.getEvent();
        ClosedReason closed = closedReason(event, invitation.rsvpDeadline(), IndiaTime.today(clock));
        boolean custom = event.getCustomCategoryName() != null;
        String type = custom ? event.getCustomCategoryName() : event.getEventCategory().getName();
        String typeCode = custom ? null : event.getEventCategory().getCode();
        RsvpEventDto about = new RsvpEventDto(type, typeCode, event.getEventDate(), event.getStartTime(), event.getEndTime(),
                event.getCity(), event.isDemo());
        return new RsvpPageDto(guest.getName(), guest.getPartySize(), guest.getResponse(), guest.getAttendeeCount(),
                guest.getDietary(), guest.getRsvpNote(), guest.getRespondedAt(), closed == null, closed, invitation,
                about);
    }
}
