package com.eventora.event;

import com.eventora.booking.BookingRepository;
import com.eventora.booking.BookingStatus;
import com.eventora.catalog.EventCategory;
import com.eventora.catalog.EventCategoryRepository;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.EventDtos.EventDto;
import com.eventora.event.EventDtos.EventOverviewDto;
import com.eventora.event.EventDtos.EventRequest;
import com.eventora.user.User;
import com.eventora.user.UserService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A customer's events. The creator becomes the OWNER. Members who can edit (OWNER, EDITOR) may change
 * details and send booking requests; only the OWNER may delete. Anyone else gets 404, so event ids
 * do not leak.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class EventService {

    public static final int MAX_EVENTS = 100;
    public static final int MAX_YEARS_AHEAD = 3;
    public static final String CUSTOM_TYPE = "custom";

    private static final EnumSet<BookingStatus> AGREED = EnumSet.of(BookingStatus.ACCEPTED, BookingStatus.CONFIRMED,
            BookingStatus.COMPLETED);

    private final EventRepository events;
    private final EventMemberRepository members;
    private final EventCategoryRepository eventCategories;
    private final BookingRepository bookings;
    private final UserService users;
    private final Clock clock;

    @Transactional(readOnly = true)
    public List<EventDto> list(Long userId) {
        users.requireActive(userId);
        return members.findByUser(userId, MemberStatus.ACCEPTED).stream()
                .map(m -> EventDto.from(m.getEvent(), m.getRole()))
                .toList();
    }

    @Transactional(readOnly = true)
    public EventDto get(Long userId, Long eventId) {
        users.requireActive(userId);
        EventMember member = requireMember(userId, eventId);
        return EventDto.from(member.getEvent(), member.getRole());
    }

    public EventDto create(Long userId, EventRequest request) {
        User owner = users.requireActive(userId);
        // One create at a time per owner, so parallel requests can't all pass the count at the cap.
        events.lockOwner(userId);
        if (events.countByOwnerId(userId) >= MAX_EVENTS) {
            throw ApiException.conflict("EVENTS_LIMIT", "You can have up to " + MAX_EVENTS + " events.");
        }
        EventCategory type = eventType(request.eventType());
        checkDate(request.eventDate());
        checkTimes(request);
        Event event = new Event(owner, type, request.title().trim(), request.eventDate(), request.city().trim());
        apply(event, type, request);
        events.save(event);
        members.save(EventMember.owner(event));
        return EventDto.from(event, MemberRole.OWNER);
    }

    public EventDto update(Long userId, Long eventId, EventRequest request) {
        users.requireActive(userId);
        EventMember member = requireEditor(userId, eventId);
        Event event = member.getEvent();
        requirePlanning(event);
        EventCategory type = eventType(request.eventType());
        checkTimes(request);
        boolean whenChanged = !event.getEventDate().equals(request.eventDate())
                || !Objects.equals(event.getStartTime(), request.startTime())
                || !Objects.equals(event.getEndTime(), request.endTime());
        if (whenChanged) {
            if (!event.getEventDate().equals(request.eventDate())) {
                checkDate(request.eventDate());
            }
            if (bookings.existsByEventIdAndStatusIn(eventId, BookingStatus.OPEN)) {
                throw ApiException.conflict("EVENT_HAS_ACTIVE_BOOKINGS",
                        "This event has open booking requests. Cancel them before changing the date or time.");
            }
        }
        event.setTitle(request.title().trim());
        event.setEventCategory(type);
        event.setEventDate(request.eventDate());
        event.setCity(request.city().trim());
        apply(event, type, request);
        events.flush();
        return EventDto.from(event, member.getRole());
    }

    public void delete(Long userId, Long eventId) {
        users.requireActive(userId);
        EventMember member = requireMember(userId, eventId);
        if (member.getRole() != MemberRole.OWNER) {
            throw ApiException.forbidden("EVENT_OWNER_ONLY", "Only the event owner can delete it.");
        }
        if (bookings.existsByEventId(eventId)) {
            throw ApiException.conflict("EVENT_HAS_BOOKINGS",
                    "This event has bookings, so it is kept for your records. Cancel open bookings instead.");
        }
        members.deleteAllOfEvent(eventId);
        events.deleteById(eventId);
    }

    @Transactional(readOnly = true)
    public EventOverviewDto overview(Long userId, Long eventId) {
        users.requireActive(userId);
        EventMember member = requireMember(userId, eventId);
        Event event = member.getEvent();
        Map<BookingStatus, Long> byStatus = new EnumMap<>(BookingStatus.class);
        for (BookingStatus status : BookingStatus.values()) {
            byStatus.put(status, 0L);
        }
        long open = 0;
        BigDecimal agreed = BigDecimal.ZERO.setScale(2);
        BigDecimal paid = BigDecimal.ZERO.setScale(2);
        for (BookingRepository.StatusTotals totals : bookings.totalsByStatus(eventId)) {
            byStatus.put(totals.getStatus(), totals.getCount());
            if (totals.getStatus().isOpen()) {
                open += totals.getCount();
            }
            if (AGREED.contains(totals.getStatus()) && totals.getAgreed() != null) {
                agreed = agreed.add(totals.getAgreed());
            }
            if (totals.getNetPaid() != null) {
                paid = paid.add(totals.getNetPaid());
            }
        }
        BigDecimal remaining = event.getTotalBudget() == null ? null : event.getTotalBudget().subtract(agreed);
        long daysToGo = ChronoUnit.DAYS.between(IndiaTime.today(clock), event.getEventDate());
        return new EventOverviewDto(EventDto.from(event, member.getRole()), byStatus, open, agreed, paid, remaining,
                daysToGo);
    }

    /** The event, if the user is an accepted member who can edit it (used when sending booking requests). */
    @Transactional(readOnly = true)
    public Event requireEditable(Long userId, Long eventId) {
        return requireEditor(userId, eventId).getEvent();
    }

    private EventMember requireMember(Long userId, Long eventId) {
        return members.findByEventAndUser(eventId, userId, MemberStatus.ACCEPTED)
                .orElseThrow(() -> ApiException.notFound("Event"));
    }

    private EventMember requireEditor(Long userId, Long eventId) {
        EventMember member = requireMember(userId, eventId);
        if (!member.getRole().canEdit()) {
            throw ApiException.forbidden("EVENT_READ_ONLY", "You can view this event but not change it.");
        }
        return member;
    }

    private static void requirePlanning(Event event) {
        if (event.getStatus() != EventStatus.PLANNING) {
            throw ApiException.conflict("EVENT_CLOSED", "This event is " + event.getStatus().name().toLowerCase(Locale.ROOT)
                    + " and can no longer be changed.");
        }
    }

    private EventCategory eventType(String code) {
        String normalised = code == null ? "" : code.trim().toLowerCase(Locale.ROOT);
        return eventCategories.findByCodeAndActiveTrue(normalised)
                .orElseThrow(() -> ApiException.invalidFields(Map.of("eventType", "Choose an event type from the list.")));
    }

    private void checkDate(LocalDate date) {
        LocalDate today = IndiaTime.today(clock);
        if (date.isBefore(today)) {
            throw ApiException.invalidFields(Map.of("eventDate", "The event date cannot be in the past."));
        }
        if (date.isAfter(today.plusYears(MAX_YEARS_AHEAD))) {
            throw ApiException.invalidFields(Map.of("eventDate",
                    "The event date must be within " + MAX_YEARS_AHEAD + " years."));
        }
    }

    private static void checkTimes(EventRequest request) {
        if (request.startTime() == null && request.endTime() != null) {
            throw ApiException.invalidFields(Map.of("startTime", "Enter a start time, or leave both times empty."));
        }
        if (request.endTime() != null && !request.endTime().isAfter(request.startTime())) {
            throw ApiException.invalidFields(Map.of("endTime", "The end time must be after the start time."));
        }
    }

    private static void apply(Event event, EventCategory type, EventRequest request) {
        if (CUSTOM_TYPE.equals(type.getCode())) {
            String name = blankToNull(request.customCategoryName());
            if (name == null) {
                throw ApiException.invalidFields(Map.of("customCategoryName", "Give your event type a name."));
            }
            event.setCustomCategoryName(name);
        } else {
            event.setCustomCategoryName(null);
        }
        event.setDescription(blankToNull(request.description()));
        event.setStartTime(request.startTime());
        event.setEndTime(request.endTime());
        event.setVenueAddress(blankToNull(request.venueAddress()));
        event.setGuestCount(request.guestCount());
        event.setTotalBudget(request.totalBudget());
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
