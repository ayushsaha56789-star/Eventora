package com.eventora.checklist;

import com.eventora.catalog.SuggestedServiceRepository;
import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.checklist.ChecklistDtos.ChecklistDto;
import com.eventora.checklist.ChecklistDtos.ServiceDto;
import com.eventora.checklist.ChecklistDtos.SuggestedResultDto;
import com.eventora.checklist.ChecklistDtos.SummaryDto;
import com.eventora.checklist.ChecklistDtos.TaskDto;
import com.eventora.checklist.ChecklistDtos.TaskRequest;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.event.EventMember;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * An event's planning checklist. Members read it; OWNER and EDITOR change it while the event is
 * open. Suggested tasks come from {@link ChecklistPlanner}, in the language of the user who adds them.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class ChecklistService {

    public static final int MAX_TASKS = 300;
    static final int TITLE_MAX = 160;
    static final int NOTE_MAX = 500;

    /** Open first; then by due date (none last), higher priority, oldest. Done tasks at the end. */
    static final Comparator<ChecklistTask> ORDER = Comparator.comparing(ChecklistTask::isDone)
            .thenComparing(ChecklistTask::getDueDate, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(ChecklistTask::getPriority, Comparator.reverseOrder())
            .thenComparing(ChecklistTask::getId);

    private final EventAccess access;
    private final ChecklistTaskRepository tasks;
    private final SuggestedServiceRepository suggestedServices;
    private final VendorCategoryRepository vendorCategories;
    private final Clock clock;

    @Transactional(readOnly = true)
    public ChecklistDto get(Long userId, Long eventId) {
        return build(access.member(userId, eventId));
    }

    public TaskDto add(Long userId, Long eventId, TaskRequest request) {
        EventMember editor = access.editor(userId, eventId);
        // Under the event's lock, so tasks added at the same moment can't pass the cap together.
        access.lock(editor.getEvent());
        if (tasks.countByEventId(eventId) >= MAX_TASKS) {
            throw limit();
        }
        ChecklistTask task = new ChecklistTask(editor.getEvent(), request.title().strip(), false);
        apply(task, request);
        return dto(tasks.saveAndFlush(task), today());
    }

    public TaskDto update(Long userId, Long eventId, Long taskId, TaskRequest request) {
        access.editor(userId, eventId);
        ChecklistTask task = find(eventId, taskId);
        apply(task, request);
        return dto(tasks.saveAndFlush(task), today());
    }

    public TaskDto setDone(Long userId, Long eventId, Long taskId, boolean done) {
        access.editor(userId, eventId);
        ChecklistTask task = find(eventId, taskId);
        task.markDone(done, clock.instant());
        return dto(tasks.saveAndFlush(task), today());
    }

    public void delete(Long userId, Long eventId, Long taskId) {
        access.editor(userId, eventId);
        tasks.delete(find(eventId, taskId));
    }

    /**
     * Adds the suggested tasks for the event type. A suggestion whose title is already on the
     * checklist (in any case) is skipped, so this can be run again safely.
     */
    public SuggestedResultDto addSuggested(Long userId, Long eventId) {
        EventMember editor = access.editor(userId, eventId);
        Event event = editor.getEvent();
        access.lock(event);
        List<ChecklistTask> existing = tasks.findByEventId(eventId);
        Set<String> titles = new HashSet<>();
        existing.forEach(t -> titles.add(key(t.getTitle())));

        List<ChecklistPlanner.Service> services = suggestedServices
                .findAllByEventCategoryIdOrderBySortOrderAsc(event.getEventCategory().getId()).stream()
                .map(s -> new ChecklistPlanner.Service(s.getVendorCategory(), s.isEssential()))
                .toList();
        List<ChecklistTask> added = new ArrayList<>();
        for (ChecklistPlanner.Planned p : ChecklistPlanner.plan(event.getEventDate(), today(), services,
                editor.getUser().getPreferredLanguage())) {
            if (titles.add(key(p.title()))) {
                ChecklistTask t = new ChecklistTask(event, p.title(), true);
                t.setDueDate(p.dueDate());
                t.setPriority(p.priority());
                t.setVendorCategory(p.category());
                added.add(t);
            }
        }
        if (existing.size() + added.size() > MAX_TASKS) {
            throw limit();
        }
        tasks.saveAllAndFlush(added);
        return new SuggestedResultDto(added.size(), build(editor));
    }

    /**
     * A task the assistant suggested. {@code daysBefore} null means no due date; {@code serviceCode}
     * is ignored when the service type no longer exists.
     */
    public record AssistantTask(String title, String note, Integer daysBefore, TaskPriority priority,
                                String serviceCode) {
    }

    /**
     * Adds the assistant's checklist. Like {@link #addSuggested}, a task whose title is already on the
     * checklist (in any case) is skipped. Due dates are counted back from the event date and kept
     * between today and the event. Returns how many tasks were added.
     */
    public int addFromAssistant(Long userId, Long eventId, List<AssistantTask> items) {
        EventMember editor = access.editor(userId, eventId);
        Event event = editor.getEvent();
        access.lock(event);
        List<ChecklistTask> existing = tasks.findByEventId(eventId);
        Set<String> titles = new HashSet<>();
        existing.forEach(t -> titles.add(key(t.getTitle())));
        LocalDate today = today();

        List<ChecklistTask> added = new ArrayList<>();
        for (AssistantTask item : items) {
            String title = item.title() == null ? "" : cut(item.title().strip(), TITLE_MAX);
            if (title.isEmpty() || !titles.add(key(title))) {
                continue;
            }
            ChecklistTask t = new ChecklistTask(event, title, true);
            String note = item.note() == null || item.note().isBlank() ? null : cut(item.note().strip(), NOTE_MAX);
            t.setNote(note);
            if (item.daysBefore() != null) {
                t.setDueDate(ChecklistPlanner.clamp(event.getEventDate().minusDays(Math.max(0, item.daysBefore())),
                        event.getEventDate(), today));
            }
            t.setPriority(item.priority() == null ? TaskPriority.MEDIUM : item.priority());
            if (item.serviceCode() != null && !item.serviceCode().isBlank()) {
                vendorCategories.findByCodeAndActiveTrue(item.serviceCode().strip()).ifPresent(t::setVendorCategory);
            }
            added.add(t);
        }
        if (existing.size() + added.size() > MAX_TASKS) {
            throw limit();
        }
        tasks.saveAllAndFlush(added);
        return added.size();
    }

    /** Open and overdue task counts for the event overview. */
    @Transactional(readOnly = true)
    public SummaryDto summary(Long eventId) {
        return summarise(tasks.findByEventId(eventId), today());
    }

    private void apply(ChecklistTask task, TaskRequest request) {
        VendorCategory service = null;
        String code = request.serviceCode() == null || request.serviceCode().isBlank() ? null
                : request.serviceCode().strip();
        if (code != null) {
            service = vendorCategories.findByCodeAndActiveTrue(code)
                    .orElseThrow(() -> ApiException.invalidFields(Map.of("serviceCode", "Unknown service type.")));
        }
        task.setTitle(request.title().strip());
        task.setNote(request.note() == null || request.note().isBlank() ? null : request.note().strip());
        task.setDueDate(request.dueDate());
        task.setPriority(request.priority() == null ? TaskPriority.MEDIUM : request.priority());
        task.setVendorCategory(service);
        task.markDone(Boolean.TRUE.equals(request.done()), clock.instant());
    }

    private ChecklistDto build(EventMember member) {
        LocalDate today = today();
        List<ChecklistTask> all = new ArrayList<>(tasks.findByEventId(member.getEvent().getId()));
        all.sort(ORDER);
        return new ChecklistDto(member.getEvent().getId(), EventAccess.canEdit(member), summarise(all, today),
                all.stream().map(t -> dto(t, today)).toList());
    }

    static SummaryDto summarise(List<ChecklistTask> all, LocalDate today) {
        int done = 0;
        int overdue = 0;
        int week = 0;
        for (ChecklistTask t : all) {
            if (t.isDone()) {
                done++;
            } else if (t.getDueDate() != null) {
                if (t.getDueDate().isBefore(today)) {
                    overdue++;
                } else if (t.getDueDate().isBefore(today.plusDays(7))) {
                    week++;
                }
            }
        }
        int total = all.size();
        int percent = total == 0 ? 0 : (int) Math.floor(done * 100.0 / total);
        return new SummaryDto(total, done, total - done, overdue, week, percent);
    }

    private static TaskDto dto(ChecklistTask t, LocalDate today) {
        VendorCategory c = t.getVendorCategory();
        return new TaskDto(t.getId(), t.getTitle(), t.getNote(), t.getDueDate(), t.getPriority(),
                c == null ? null : new ServiceDto(c.getCode(), c.getName(), c.getIcon()), t.isDone(), t.getDoneAt(),
                t.isSuggested(), !t.isDone() && t.getDueDate() != null && t.getDueDate().isBefore(today),
                t.getCreatedAt(), t.getUpdatedAt());
    }

    private ChecklistTask find(Long eventId, Long taskId) {
        return tasks.findByIdAndEventId(taskId, eventId).orElseThrow(() -> ApiException.notFound("Task"));
    }

    private LocalDate today() {
        return IndiaTime.today(clock);
    }

    private static String cut(String text, int max) {
        if (text.length() <= max) {
            return text;
        }
        int end = Character.isHighSurrogate(text.charAt(max - 2)) ? max - 2 : max - 1;
        return text.substring(0, end).stripTrailing() + "…";
    }

    private static String key(String title) {
        return title.strip().toLowerCase(Locale.ROOT);
    }

    private static ApiException limit() {
        return ApiException.conflict("TASKS_LIMIT", "An event's checklist can have up to " + MAX_TASKS + " tasks.");
    }
}
