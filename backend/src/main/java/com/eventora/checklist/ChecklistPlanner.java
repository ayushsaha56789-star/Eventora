package com.eventora.checklist;

import com.eventora.catalog.VendorCategory;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.context.support.ResourceBundleMessageSource;

/**
 * The suggested checklist for an event: one "book" task per suggested service of the event type,
 * plus the usual planning steps. Due dates count back from the event date; they are clamped so
 * nothing is due before today or after the event (except the follow-up, two days after it).
 *
 * <p>Lead times are rules of thumb, not advice from any vendor: venues 90 days ahead, other
 * essential services 45, the rest 21.
 */
public final class ChecklistPlanner {

    public static final int VENUE_LEAD_DAYS = 90;
    public static final int ESSENTIAL_LEAD_DAYS = 45;
    public static final int OTHER_LEAD_DAYS = 21;

    private static final ResourceBundleMessageSource TEXT = new ResourceBundleMessageSource();

    static {
        TEXT.setBasename("i18n/checklist");
        TEXT.setDefaultEncoding("UTF-8");
        TEXT.setFallbackToSystemLocale(false);
    }

    private ChecklistPlanner() {
    }

    /** A suggested service of the event type: what to book and whether the event needs it. */
    public record Service(VendorCategory category, boolean essential) {
    }

    /**
     * {@code step} names the step: "book.<service code>" for a service, else the planning step,
     * such as "generic.budget". {@code essential} is true for a service the event type needs.
     */
    public record Planned(String title, LocalDate dueDate, TaskPriority priority, VendorCategory category,
                          String step, boolean essential) {
    }

    private record Step(String key, int offsetDays, TaskPriority priority) {
    }

    private static final List<Step> BEFORE = List.of(
            new Step("generic.budget", -80, TaskPriority.HIGH),
            new Step("generic.guests", -60, TaskPriority.MEDIUM),
            new Step("generic.invite", -30, TaskPriority.MEDIUM),
            new Step("generic.rsvp", -10, TaskPriority.HIGH),
            new Step("generic.timings", -3, TaskPriority.HIGH));
    private static final Step AFTER = new Step("generic.after", 2, TaskPriority.MEDIUM);

    /** {@code language} is "en" or "hi"; anything else gets English. */
    public static List<Planned> plan(LocalDate eventDate, LocalDate today, List<Service> services, String language) {
        Locale locale = "hi".equals(language) ? Locale.forLanguageTag("hi") : Locale.ROOT;
        List<Planned> planned = new ArrayList<>();
        planned.add(step(BEFORE.get(0), eventDate, today, locale));
        for (Service s : services) {
            String code = s.category().getCode();
            int lead = "venues".equals(code) ? VENUE_LEAD_DAYS : s.essential() ? ESSENTIAL_LEAD_DAYS : OTHER_LEAD_DAYS;
            String title = TEXT.getMessage("book." + code, null, null, locale);
            if (title == null) {
                title = TEXT.getMessage("book.fallback", new Object[] {s.category().getName()}, locale);
            }
            planned.add(new Planned(title, clamp(eventDate.minusDays(lead), eventDate, today),
                    s.essential() ? TaskPriority.HIGH : TaskPriority.MEDIUM, s.category(), "book." + code,
                    s.essential()));
        }
        for (Step step : BEFORE.subList(1, BEFORE.size())) {
            planned.add(step(step, eventDate, today, locale));
        }
        planned.add(new Planned(TEXT.getMessage(AFTER.key(), null, locale), eventDate.plusDays(AFTER.offsetDays()),
                AFTER.priority(), null, AFTER.key(), false));
        return List.copyOf(planned);
    }

    private static Planned step(Step step, LocalDate eventDate, LocalDate today, Locale locale) {
        return new Planned(TEXT.getMessage(step.key(), null, locale),
                clamp(eventDate.plusDays(step.offsetDays()), eventDate, today), step.priority(), null, step.key(), false);
    }

    /** Not before today, not after the event. For an event already past, its own date. */
    static LocalDate clamp(LocalDate due, LocalDate eventDate, LocalDate today) {
        if (eventDate.isBefore(today)) {
            return eventDate;
        }
        if (due.isBefore(today)) {
            return today;
        }
        return due.isAfter(eventDate) ? eventDate : due;
    }
}
