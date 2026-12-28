package com.eventora.checklist;

import com.eventora.auth.AuthUser;
import com.eventora.checklist.ChecklistDtos.ChecklistDto;
import com.eventora.checklist.ChecklistDtos.DoneRequest;
import com.eventora.checklist.ChecklistDtos.SuggestedResultDto;
import com.eventora.checklist.ChecklistDtos.TaskDto;
import com.eventora.checklist.ChecklistDtos.TaskRequest;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** An event's planning checklist. Customers only, like the rest of /api/events (see SecurityConfig). */
@RestController
@RequestMapping("/api/events/{id}/tasks")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Checklist", description = "An event's planning checklist")
public class ChecklistController {

    private final ChecklistService checklistService;

    @GetMapping
    @Operation(summary = "The checklist with a progress summary, open tasks first")
    public ApiResponse<ChecklistDto> list(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(checklistService.get(user.id(), id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a task")
    public ApiResponse<TaskDto> add(AuthUser user, @PathVariable Long id, @Valid @RequestBody TaskRequest request) {
        return ApiResponse.ok(checklistService.add(user.id(), id, request), "Task added.");
    }

    @PostMapping("/suggested")
    @Operation(summary = "Add the suggested tasks for the event type (skips ones already there)")
    public ApiResponse<SuggestedResultDto> addSuggested(AuthUser user, @PathVariable Long id) {
        SuggestedResultDto result = checklistService.addSuggested(user.id(), id);
        return ApiResponse.ok(result, result.added() == 0 ? "The suggested tasks are already on your checklist."
                : "Suggested tasks added: " + result.added() + ".");
    }

    @PutMapping("/{taskId}")
    @Operation(summary = "Replace a task")
    public ApiResponse<TaskDto> update(AuthUser user, @PathVariable Long id, @PathVariable Long taskId,
                                       @Valid @RequestBody TaskRequest request) {
        return ApiResponse.ok(checklistService.update(user.id(), id, taskId, request), "Task updated.");
    }

    @PutMapping("/{taskId}/done")
    @Operation(summary = "Tick or untick a task")
    public ApiResponse<TaskDto> setDone(AuthUser user, @PathVariable Long id, @PathVariable Long taskId,
                                        @Valid @RequestBody DoneRequest request) {
        return ApiResponse.ok(checklistService.setDone(user.id(), id, taskId, request.done()));
    }

    @DeleteMapping("/{taskId}")
    @Operation(summary = "Delete a task")
    public ApiResponse<Void> delete(AuthUser user, @PathVariable Long id, @PathVariable Long taskId) {
        checklistService.delete(user.id(), id, taskId);
        return ApiResponse.ok(null, "Task deleted.");
    }
}
