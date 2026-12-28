package com.eventora.checklist;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.catalog.VendorCategory;
import com.eventora.checklist.ChecklistDtos.SummaryDto;
import com.eventora.checklist.ChecklistPlanner.Planned;
import com.eventora.checklist.ChecklistPlanner.Service;
import java.lang.reflect.Constructor;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** The suggested checklist: order, lead times, clamping and language. */
class ChecklistPlannerTest {

    private static final LocalDate TODAY = LocalDate.of(2027, 1, 10);

    private static VendorCategory category(String code, String name) {
        try {
            Constructor<VendorCategory> c = VendorCategory.class.getDeclaredConstructor();
            c.setAccessible(true);
            VendorCategory category = c.newInstance();
            ReflectionTestUtils.setField(category, "code", code);
            ReflectionTestUtils.setField(category, "name", name);
            return category;
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    private static final List<Service> PARTY = List.of(
            new Service(category("venues", "Venues"), true),
            new Service(category("caterers", "Caterers"), true),
            new Service(category("photographers", "Photographers"), false));

    @Test
    void aFarEventGetsEveryStepAtItsLeadTime() {
        LocalDate event = TODAY.plusDays(200);
        List<Planned> plan = ChecklistPlanner.plan(event, TODAY, PARTY, "en");

        assertThat(plan).extracting(Planned::title).containsExactly(
                "Agree the budget split", "Book the venue", "Book a caterer", "Book a photographer",
                "Make the guest list", "Send the invitations", "Confirm RSVPs and the final headcount",
                "Confirm timings with every vendor", "Settle balances and thank your vendors");
        assertThat(plan).extracting(Planned::dueDate).containsExactly(
                event.minusDays(80), event.minusDays(90), event.minusDays(45), event.minusDays(21),
                event.minusDays(60), event.minusDays(30), event.minusDays(10), event.minusDays(3),
                event.plusDays(2));
        assertThat(plan).extracting(Planned::priority).containsExactly(
                TaskPriority.HIGH, TaskPriority.HIGH, TaskPriority.HIGH, TaskPriority.MEDIUM,
                TaskPriority.MEDIUM, TaskPriority.MEDIUM, TaskPriority.HIGH, TaskPriority.HIGH,
                TaskPriority.MEDIUM);
        assertThat(plan.get(1).category().getCode()).isEqualTo("venues");
        assertThat(plan.get(0).category()).isNull();
        assertThat(plan.get(8).category()).isNull();
    }

    @Test
    void aSoonEventHasNothingDueBeforeToday() {
        LocalDate event = TODAY.plusDays(20);
        List<Planned> plan = ChecklistPlanner.plan(event, TODAY, PARTY, "en");

        // Budget (-80), venue (-90), caterer (-45), photographer (-21), guests (-60), invite (-30): all today.
        assertThat(plan.subList(0, 6)).extracting(Planned::dueDate).containsOnly(TODAY);
        assertThat(plan.get(6).dueDate()).isEqualTo(event.minusDays(10));
        assertThat(plan.get(7).dueDate()).isEqualTo(event.minusDays(3));
        assertThat(plan.get(8).dueDate()).isEqualTo(event.plusDays(2));
    }

    @Test
    void anEventTodayOrPastIsDueOnItsOwnDate() {
        assertThat(ChecklistPlanner.plan(TODAY, TODAY, PARTY, "en").subList(0, 8))
                .extracting(Planned::dueDate).containsOnly(TODAY);

        LocalDate past = TODAY.minusDays(5);
        List<Planned> plan = ChecklistPlanner.plan(past, TODAY, PARTY, "en");
        assertThat(plan.subList(0, 8)).extracting(Planned::dueDate).containsOnly(past);
        assertThat(plan.get(8).dueDate()).isEqualTo(past.plusDays(2));
    }

    @Test
    void clampKeepsADueDateBetweenTodayAndTheEvent() {
        LocalDate event = TODAY.plusDays(30);
        assertThat(ChecklistPlanner.clamp(TODAY.minusDays(1), event, TODAY)).isEqualTo(TODAY);
        assertThat(ChecklistPlanner.clamp(TODAY.plusDays(5), event, TODAY)).isEqualTo(TODAY.plusDays(5));
        assertThat(ChecklistPlanner.clamp(event.plusDays(1), event, TODAY)).isEqualTo(event);
        assertThat(ChecklistPlanner.clamp(TODAY.minusDays(9), TODAY.minusDays(3), TODAY)).isEqualTo(TODAY.minusDays(3));
    }

    @Test
    void hindiUsersGetHindiTitles() {
        List<Planned> plan = ChecklistPlanner.plan(TODAY.plusDays(100), TODAY, PARTY, "hi");

        assertThat(plan.get(0).title()).isEqualTo("बजट का बँटवारा तय करें");
        assertThat(plan.get(1).title()).isEqualTo("वेन्यू बुक करें");
        assertThat(plan.get(8).title()).isEqualTo("बकाया चुकाएँ और वेंडरों को धन्यवाद दें");
    }

    @Test
    void anUnknownLanguageGetsEnglish() {
        assertThat(ChecklistPlanner.plan(TODAY.plusDays(100), TODAY, PARTY, "fr").get(1).title())
                .isEqualTo("Book the venue");
        assertThat(ChecklistPlanner.plan(TODAY.plusDays(100), TODAY, PARTY, null).get(1).title())
                .isEqualTo("Book the venue");
    }

    @Test
    void aServiceWithoutItsOwnTitleUsesItsName() {
        List<Service> services = List.of(new Service(category("fireworks", "Fireworks"), false));

        assertThat(ChecklistPlanner.plan(TODAY.plusDays(100), TODAY, services, "en").get(1).title())
                .isEqualTo("Book Fireworks");
        assertThat(ChecklistPlanner.plan(TODAY.plusDays(100), TODAY, services, "hi").get(1).title())
                .isEqualTo("Fireworks बुक करें");
    }

    @Test
    void theSummaryCountsOverdueAndThisWeeksOpenTasks() {
        Instant now = Instant.parse("2027-01-10T06:00:00Z");
        ChecklistTask overdue = task(TODAY.minusDays(1), false, now);
        ChecklistTask dueToday = task(TODAY, false, now);
        ChecklistTask dueIn6 = task(TODAY.plusDays(6), false, now);
        ChecklistTask dueIn7 = task(TODAY.plusDays(7), false, now);
        ChecklistTask noDate = task(null, false, now);
        ChecklistTask doneLate = task(TODAY.minusDays(3), true, now);

        SummaryDto summary = ChecklistService.summarise(
                List.of(overdue, dueToday, dueIn6, dueIn7, noDate, doneLate), TODAY);

        assertThat(summary).isEqualTo(new SummaryDto(6, 1, 5, 1, 2, 16));
        assertThat(ChecklistService.summarise(List.of(), TODAY)).isEqualTo(new SummaryDto(0, 0, 0, 0, 0, 0));
    }

    @Test
    void markingDoneSetsAndClearsTheTime() {
        Instant first = Instant.parse("2027-01-10T06:00:00Z");
        Instant later = Instant.parse("2027-01-11T06:00:00Z");
        ChecklistTask task = task(null, false, first);

        task.markDone(true, first);
        assertThat(task.getDoneAt()).isEqualTo(first);
        task.markDone(true, later);
        assertThat(task.getDoneAt()).as("ticking again keeps the first time").isEqualTo(first);
        task.markDone(false, later);
        assertThat(task.isDone()).isFalse();
        assertThat(task.getDoneAt()).isNull();
    }

    private static ChecklistTask task(LocalDate due, boolean done, Instant now) {
        ChecklistTask task = new ChecklistTask(null, "Task", false);
        task.setDueDate(due);
        task.markDone(done, now);
        return task;
    }
}
