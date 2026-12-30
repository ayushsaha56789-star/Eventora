package com.eventora.calendar;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingStatus;
import com.eventora.calendar.IcsWriter.Details;
import com.eventora.checklist.ChecklistTask;
import com.eventora.checklist.ChecklistTaskRepository;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.event.EventMember;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * An event's calendar file: the event itself, its confirmed (and completed) bookings, and the
 * open checklist tasks that have a due date, as all-day reminders that do not block time.
 * Text is in the language of the member who downloads it.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CalendarService {

    private static final EnumSet<BookingStatus> SHOWN = EnumSet.of(BookingStatus.CONFIRMED, BookingStatus.COMPLETED);
    private static final ResourceBundleMessageSource TEXT = new ResourceBundleMessageSource();

    static {
        TEXT.setBasename("i18n/calendar");
        TEXT.setDefaultEncoding("UTF-8");
        TEXT.setFallbackToSystemLocale(false);
    }

    private final EventAccess access;
    private final CalendarBookingRepository bookings;
    private final ChecklistTaskRepository tasks;
    private final Clock clock;

    public String eventCalendar(Long userId, Long eventId) {
        EventMember member = access.member(userId, eventId);
        Event event = member.getEvent();
        Locale locale = locale(member.getUser().getPreferredLanguage());
        String location = location(event.getVenueAddress(), event.getCity());

        IcsWriter ics = new IcsWriter(event.getTitle(), clock.instant());
        addEvent(ics, "event-" + event.getId() + "@eventora", event, event.getTitle(),
                join(event.getDescription(), TEXT.getMessage("event.footer", null, locale)), location);
        for (Booking b : bookings.findByEventIdAndStatusInOrderByStartAtAscIdAsc(eventId, SHOWN)) {
            String vendor = b.getVendorProfile().getBusinessName();
            String summary = b.getPackageName() == null || b.getPackageName().isBlank() ? vendor
                    : TEXT.getMessage("booking.summary", new Object[] {vendor, b.getPackageName()}, locale);
            Details details = new Details(summary, TEXT.getMessage("booking.description", null, locale),
                    location, false);
            String uid = "booking-" + b.getId() + "@eventora";
            if (b.isAllDay()) {
                ics.allDay(uid, IndiaTime.dateOf(b.getStartAt()), IndiaTime.dateOf(b.getEndAt().minusSeconds(1)), details);
            } else {
                ics.timed(uid, b.getStartAt(), b.getEndAt(), details);
            }
        }
        tasks.findByEventId(eventId).stream()
                .filter(t -> !t.isDone() && t.getDueDate() != null)
                .sorted(Comparator.comparing(ChecklistTask::getDueDate).thenComparing(ChecklistTask::getId))
                .forEach(t -> ics.allDay("task-" + t.getId() + "@eventora", t.getDueDate(), t.getDueDate(),
                        new Details(TEXT.getMessage("task.summary", new Object[] {t.getTitle()}, locale),
                                t.getNote(), null, true)));
        return ics.finish();
    }

    /**
     * Adds the event at its date and time (India time); without a start time it is all day, and
     * without an end time it runs to midnight.
     */
    static void addEvent(IcsWriter ics, String uid, Event event, String summary, String description, String location) {
        Details details = new Details(summary, description, location, false);
        if (event.getStartTime() == null) {
            ics.allDay(uid, event.getEventDate(), event.getEventDate(), details);
            return;
        }
        Instant start = IndiaTime.at(event.getEventDate(), event.getStartTime());
        Instant end = event.getEndTime() == null ? IndiaTime.startOfDay(event.getEventDate().plusDays(1))
                : IndiaTime.at(event.getEventDate(), event.getEndTime());
        ics.timed(uid, start, end, details);
    }

    /**
     * The calendar file a guest downloads from their RSVP page: only the event, described by the
     * invitation. It carries no bookings, tasks or anything else about the host's plans, and
     * {@code uid} (from the guest's link) doesn't show the event's id.
     */
    public String invitationCalendar(Event event, Invite invite, String language, String uid) {
        Locale locale = locale(language);
        IcsWriter ics = new IcsWriter(invite.title(), clock.instant());
        String hosts = blank(invite.hosts()) ? null
                : TEXT.getMessage("rsvp.hosts", new Object[] {invite.hosts().strip()}, locale);
        String dressCode = blank(invite.dressCode()) ? null
                : TEXT.getMessage("rsvp.dressCode", new Object[] {invite.dressCode().strip()}, locale);
        addEvent(ics, uid, event, invite.title(), join(hosts, invite.message(), dressCode),
                blank(invite.venue()) ? event.getCity() : invite.venue());
        return ics.finish();
    }

    /** What the invitation says about the event; {@code venue} replaces the city when given. */
    public record Invite(String title, String hosts, String message, String dressCode, String venue) {
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    static Locale locale(String language) {
        return "hi".equals(language) ? Locale.forLanguageTag("hi") : Locale.ROOT;
    }

    /** "Address, City", leaving the city out when the address already names it. */
    public static String location(String address, String city) {
        if (address == null || address.isBlank()) {
            return city;
        }
        if (city == null || city.isBlank() || address.toLowerCase(Locale.ROOT).contains(city.toLowerCase(Locale.ROOT))) {
            return address.strip();
        }
        return address.strip() + ", " + city.strip();
    }

    /** The non-blank parts, one per line. */
    static String join(String... parts) {
        StringBuilder sb = new StringBuilder();
        for (String p : parts) {
            if (p != null && !p.isBlank()) {
                if (!sb.isEmpty()) {
                    sb.append("\n\n");
                }
                sb.append(p.strip());
            }
        }
        return sb.toString();
    }
}
