package com.eventora.availability;

import com.eventora.auth.AuthUser;
import com.eventora.availability.AvailabilityService.BusyDay;
import com.eventora.availability.StudioCalendarService.BlockRequest;
import com.eventora.availability.StudioCalendarService.CalendarDto;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in vendor's calendar. Vendors only (see SecurityConfig). */
@RestController
@RequestMapping("/api/vendors/me/calendar")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Vendor studio")
public class StudioCalendarController {

    private final StudioCalendarService calendarService;

    @GetMapping
    @Operation(summary = "My busy days with my private notes (India time; at most 93 days)")
    public ApiResponse<CalendarDto> calendar(
            AuthUser user,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ApiResponse.ok(calendarService.calendar(user.id(), from, to));
    }

    @PutMapping("/{date}")
    @Operation(summary = "Block a day, or change its note (safe to repeat)")
    public ApiResponse<BusyDay> block(AuthUser user,
                                      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                      @Valid @RequestBody(required = false) BlockRequest request) {
        return ApiResponse.ok(calendarService.block(user.id(), date, request == null ? null : request.note()),
                "Day blocked.");
    }

    @DeleteMapping("/{date}")
    @Operation(summary = "Unblock a day (safe to repeat)")
    public ApiResponse<Void> unblock(AuthUser user,
                                     @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        calendarService.unblock(user.id(), date);
        return ApiResponse.ok(null, "Day unblocked.");
    }
}
