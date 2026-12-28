package com.eventora.calendar;

import com.eventora.auth.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** Calendar files (.ics) to import into Google Calendar, Outlook or Apple Calendar. */
@RestController
@RequiredArgsConstructor
@Tag(name = "Calendar", description = "Calendar files for an event")
public class CalendarController {

    public static final MediaType ICS = new MediaType("text", "calendar", StandardCharsets.UTF_8);

    private final CalendarService calendarService;

    @GetMapping("/api/events/{id}/calendar.ics")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "The event, its confirmed bookings and dated open tasks as a calendar file")
    public ResponseEntity<byte[]> eventCalendar(AuthUser user, @PathVariable Long id) {
        return file(calendarService.eventCalendar(user.id(), id), "eventora-event-" + id + ".ics");
    }

    /** A calendar file as a download that is not cached. */
    public static ResponseEntity<byte[]> file(String ics, String filename) {
        return ResponseEntity.ok()
                .contentType(ICS)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(filename).build().toString())
                .cacheControl(CacheControl.noStore())
                .body(ics.getBytes(StandardCharsets.UTF_8));
    }
}
