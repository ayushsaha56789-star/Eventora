package com.eventora.checklist;

import com.eventora.common.validation.PlainText;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Request and response shapes for an event's planning checklist. */
public final class ChecklistDtos {

    private ChecklistDtos() {
    }

    /**
     * Create or replace a task. {@code priority} defaults to MEDIUM and {@code done} to false;
     * {@code serviceCode} is a vendor service type.
     */
    public record TaskRequest(
            @NotBlank @Size(max = 160) @PlainText(lines = false) String title,
            @Size(max = 500) @PlainText String note,
            LocalDate dueDate,
            TaskPriority priority,
            @Size(max = 40) String serviceCode,
            Boolean done) {
    }

    public record DoneRequest(@NotNull Boolean done) {
    }

    public record ServiceDto(String code, String name, String icon) {
    }

    /** {@code overdue} is true for an open task whose due date has passed (India time). */
    public record TaskDto(Long id, String title, String note, LocalDate dueDate, TaskPriority priority,
                          ServiceDto service, boolean done, Instant doneAt, boolean suggested, boolean overdue,
                          Instant createdAt, Instant updatedAt) {
    }

    /** {@code dueThisWeek}: open tasks due in the next 7 days, today included. */
    public record SummaryDto(int total, int done, int open, int overdue, int dueThisWeek, int percentDone) {
    }

    /**
     * Open tasks first, by due date (tasks without one last), then priority; done tasks after.
     * {@code canEdit} is false for viewers and once the event is cancelled or completed.
     */
    public record ChecklistDto(Long eventId, boolean canEdit, SummaryDto summary, List<TaskDto> tasks) {
    }

    /** The checklist after adding suggestions; {@code added} is 0 when every suggestion was already there. */
    public record SuggestedResultDto(int added, ChecklistDto checklist) {
    }
}
