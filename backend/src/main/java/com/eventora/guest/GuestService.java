package com.eventora.guest;

import com.eventora.calendar.CalendarService;
import com.eventora.common.exception.ApiException;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.event.EventMember;
import com.eventora.guest.GuestDtos.BulkGuestsRequest;
import com.eventora.guest.GuestDtos.GuestDto;
import com.eventora.guest.GuestDtos.GuestListDto;
import com.eventora.guest.GuestDtos.GuestRequest;
import com.eventora.guest.GuestDtos.HostReplyRequest;
import com.eventora.guest.GuestDtos.InvitationDto;
import com.eventora.guest.GuestDtos.InvitationRequest;
import com.eventora.guest.GuestDtos.RsvpSummaryDto;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The host's side of the guest list: guests, their private RSVP links, replies the host records
 * for them, and the invitation text. Members read; OWNER and EDITOR change it while the event is open.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class GuestService {

    public static final int MAX_GUESTS = 1000;

    static final Comparator<Guest> BY_NAME = Comparator
            .comparing((Guest g) -> g.getName().toLowerCase(Locale.ROOT))
            .thenComparing(Guest::getId);

    private final EventAccess access;
    private final GuestRepository guests;
    private final InvitationRepository invitations;
    private final Clock clock;

    @Transactional(readOnly = true)
    public GuestListDto list(Long userId, Long eventId) {
        return build(access.member(userId, eventId));
    }

    @Transactional(readOnly = true)
    public RsvpSummaryDto summary(Long eventId) {
        return summarise(guests.findByEventId(eventId));
    }

    public GuestDto add(Long userId, Long eventId, GuestRequest request) {
        EventMember editor = access.editor(userId, eventId);
        access.lock(editor.getEvent());
        checkRoom(eventId, 1);
        Guest guest = new Guest(editor.getEvent(), RsvpTokens.next());
        apply(guest, request, "");
        return dto(guests.saveAndFlush(guest), true);
    }

    /** Adds every guest or none: a wrong row is reported as {@code guests[i].field}. */
    public GuestListDto addAll(Long userId, Long eventId, BulkGuestsRequest request) {
        EventMember editor = access.editor(userId, eventId);
        access.lock(editor.getEvent());
        checkRoom(eventId, request.guests().size());
        Map<String, String> errors = new LinkedHashMap<>();
        List<Guest> added = new ArrayList<>();
        for (int i = 0; i < request.guests().size(); i++) {
            Guest guest = new Guest(editor.getEvent(), RsvpTokens.next());
            try {
                apply(guest, request.guests().get(i), "guests[" + i + "].");
                added.add(guest);
            } catch (ApiException e) {
                errors.putAll(e.getFields());
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        guests.saveAllAndFlush(added);
        return build(editor);
    }

    public GuestDto update(Long userId, Long eventId, Long guestId, GuestRequest request) {
        access.editor(userId, eventId);
        Guest guest = find(eventId, guestId);
        apply(guest, request, "");
        return dto(guests.saveAndFlush(guest), true);
    }

    public void delete(Long userId, Long eventId, Long guestId) {
        access.editor(userId, eventId);
        guests.delete(find(eventId, guestId));
    }

    /** A new private link; the old one stops working at once. */
    public GuestDto newLink(Long userId, Long eventId, Long guestId) {
        access.editor(userId, eventId);
        Guest guest = find(eventId, guestId);
        guest.setRsvpToken(RsvpTokens.next());
        return dto(guests.saveAndFlush(guest), true);
    }

    /** The host records (or clears, with PENDING) a reply; allowed after the RSVP deadline. */
    public GuestDto recordReply(Long userId, Long eventId, Long guestId, HostReplyRequest request) {
        access.editor(userId, eventId);
        Guest guest = find(eventId, guestId);
        Integer attendees = attendees(request.response(), request.attendeeCount(), guest.getPartySize());
        guest.reply(request.response(), attendees, request.dietary(), text(request.note()), clock.instant());
        return dto(guests.saveAndFlush(guest), true);
    }

    /** Marks the invitation as sent (keeping the first time) or not sent. */
    public GuestDto setInvited(Long userId, Long eventId, Long guestId, boolean invited) {
        access.editor(userId, eventId);
        Guest guest = find(eventId, guestId);
        if (!invited) {
            guest.setInvitedAt(null);
        } else if (guest.getInvitedAt() == null) {
            guest.setInvitedAt(clock.instant());
        }
        return dto(guests.saveAndFlush(guest), true);
    }

    @Transactional(readOnly = true)
    public InvitationDto invitation(Long userId, Long eventId) {
        EventMember member = access.member(userId, eventId);
        return invitations.findByEventId(eventId).map(GuestService::dto)
                .orElseGet(() -> defaults(member.getEvent()));
    }

    public InvitationDto saveInvitation(Long userId, Long eventId, InvitationRequest request) {
        EventMember editor = access.editor(userId, eventId);
        Event event = editor.getEvent();
        if (request.rsvpDeadline() != null && request.rsvpDeadline().isAfter(event.getEventDate())) {
            throw ApiException.invalidFields(Map.of("rsvpDeadline", "The RSVP deadline must be on or before the event date."));
        }
        Invitation invitation = invitations.findByEventId(eventId).orElseGet(() -> new Invitation(event));
        invitation.setTitle(request.title().strip());
        invitation.setTemplateCode(request.templateCode() == null ? Invitation.DEFAULT_TEMPLATE : request.templateCode());
        invitation.setHostNames(text(request.hostNames()));
        invitation.setMessage(text(request.message()));
        invitation.setVenueText(text(request.venueText()));
        invitation.setDressCode(text(request.dressCode()));
        invitation.setRsvpDeadline(request.rsvpDeadline());
        invitation.setCollectDietary(request.collectDietary() == null || request.collectDietary());
        return dto(invitations.saveAndFlush(invitation));
    }

    // ---- Shared with the public RSVP page --------------------------------------------------

    /**
     * The number of people attending: the party size when not given, and from 1 to the party
     * size. Null when not attending.
     */
    static Integer attendees(RsvpResponse response, Integer requested, int partySize) {
        if (response != RsvpResponse.ATTENDING) {
            return null;
        }
        int count = requested == null ? partySize : requested;
        if (count < 1 || count > partySize) {
            throw ApiException.invalidFields(Map.of("attendeeCount", partySize == 1
                    ? "This invitation is for 1 person."
                    : "This invitation is for up to " + partySize + " people."));
        }
        return count;
    }

    static String text(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    static InvitationDto dto(Invitation i) {
        return new InvitationDto(i.getEvent().getId(), true, i.getTemplateCode(), i.getTitle(), i.getHostNames(),
                i.getMessage(), i.getVenueText(), i.getDressCode(), i.getRsvpDeadline(), i.isCollectDietary(),
                i.getUpdatedAt());
    }

    /**
     * What guests see until the host saves an invitation: the event's title and, when the event
     * has one, its venue address.
     */
    static InvitationDto defaults(Event event) {
        String venue = text(event.getVenueAddress()) == null ? null
                : CalendarService.location(event.getVenueAddress(), event.getCity());
        return new InvitationDto(event.getId(), false, Invitation.DEFAULT_TEMPLATE, event.getTitle(), null, null,
                venue, null, null, true, null);
    }

    static RsvpSummaryDto summarise(List<Guest> all) {
        int invited = 0;
        int pending = 0;
        int attending = 0;
        int declined = 0;
        int people = 0;
        int expected = 0;
        int awaiting = 0;
        Map<Dietary, Integer> dietary = new EnumMap<>(Dietary.class);
        for (Dietary d : Dietary.values()) {
            dietary.put(d, 0);
        }
        for (Guest g : all) {
            people += g.getPartySize();
            if (g.getInvitedAt() != null) {
                invited++;
            }
            switch (g.getResponse()) {
                case PENDING -> {
                    pending++;
                    awaiting += g.getPartySize();
                }
                case ATTENDING -> {
                    attending++;
                    expected += g.getAttendeeCount();
                    if (g.getDietary() != null) {
                        dietary.merge(g.getDietary(), g.getAttendeeCount(), Integer::sum);
                    }
                }
                case DECLINED -> declined++;
            }
        }
        return new RsvpSummaryDto(all.size(), invited, pending, attending, declined, people, expected, awaiting,
                dietary);
    }

    // ---- Helpers ---------------------------------------------------------------------------

    private void apply(Guest guest, GuestRequest request, String prefix) {
        Map<String, String> errors = new LinkedHashMap<>();
        String phone = null;
        try {
            phone = Phones.normalise(request.phone());
        } catch (IllegalArgumentException e) {
            errors.put(prefix + "phone", e.getMessage());
        }
        int partySize = request.partySize() == null ? 1 : request.partySize();
        if (guest.getAttendeeCount() != null && partySize < guest.getAttendeeCount()) {
            errors.put(prefix + "partySize", guest.getAttendeeCount() + " people from this party said they will come, "
                    + "so the party size cannot be smaller.");
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        guest.setName(request.name().strip());
        guest.setPhone(phone);
        guest.setEmail(text(request.email()));
        guest.setGroupLabel(text(request.groupLabel()));
        guest.setPartySize(partySize);
    }

    /** Callers lock the event first, so parallel adds can't all pass the count together. */
    private void checkRoom(Long eventId, int adding) {
        if (guests.countByEventId(eventId) + adding > MAX_GUESTS) {
            throw ApiException.conflict("GUESTS_LIMIT", "An event's guest list can have up to " + MAX_GUESTS + " entries.");
        }
    }

    private GuestListDto build(EventMember member) {
        List<Guest> all = new ArrayList<>(guests.findByEventId(member.getEvent().getId()));
        all.sort(BY_NAME);
        boolean showLinks = member.getRole().canEdit();
        return new GuestListDto(member.getEvent().getId(), EventAccess.canEdit(member), summarise(all),
                all.stream().map(g -> dto(g, showLinks)).toList());
    }

    private Guest find(Long eventId, Long guestId) {
        return guests.findByIdAndEventId(guestId, eventId).orElseThrow(() -> ApiException.notFound("Guest"));
    }

    static GuestDto dto(Guest g, boolean showLink) {
        return new GuestDto(g.getId(), g.getName(), g.getPhone(), g.getEmail(), g.getGroupLabel(), g.getPartySize(),
                g.getResponse(), g.getAttendeeCount(), g.getDietary(), g.getRsvpNote(), g.getRespondedAt(),
                g.getInvitedAt(), showLink ? g.getRsvpToken() : null, g.getCreatedAt(), g.getUpdatedAt());
    }
}
