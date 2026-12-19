package com.eventora.event;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.event.EventDtos.EventDto;
import com.eventora.event.EventDtos.EventOverviewDto;
import com.eventora.event.EventDtos.EventRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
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

/** Customers only (see SecurityConfig). */
@RestController
@RequestMapping("/api/events")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Events", description = "A customer's events")
public class EventController {

    private final EventService eventService;

    @GetMapping
    @Operation(summary = "My events, soonest first")
    public ApiResponse<List<EventDto>> list(AuthUser user) {
        return ApiResponse.ok(eventService.list(user.id()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create an event")
    public ApiResponse<EventDto> create(AuthUser user, @Valid @RequestBody EventRequest request) {
        return ApiResponse.ok(eventService.create(user.id(), request), "Event created.");
    }

    @GetMapping("/{id}")
    @Operation(summary = "One of my events")
    public ApiResponse<EventDto> get(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(eventService.get(user.id(), id));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace an event's details")
    public ApiResponse<EventDto> update(AuthUser user, @PathVariable Long id, @Valid @RequestBody EventRequest request) {
        return ApiResponse.ok(eventService.update(user.id(), id, request), "Event updated.");
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete an event that has no bookings")
    public ApiResponse<Void> delete(AuthUser user, @PathVariable Long id) {
        eventService.delete(user.id(), id);
        return ApiResponse.ok(null, "Event deleted.");
    }

    @GetMapping("/{id}/overview")
    @Operation(summary = "An event with booking counts, agreed and paid totals and budget left")
    public ApiResponse<EventOverviewDto> overview(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(eventService.overview(user.id(), id));
    }
}
