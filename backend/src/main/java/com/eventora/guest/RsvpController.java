package com.eventora.guest;

import com.eventora.calendar.CalendarController;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.common.web.FixedWindowLimiter;
import com.eventora.config.RsvpProperties;
import com.eventora.guest.GuestDtos.RsvpPageDto;
import com.eventora.guest.GuestDtos.RsvpRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Clock;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public RSVP links: no login, the private token in the path is the only key. Requests are limited
 * per client address ({@code eventora.rsvp.*}) so links can't practically be guessed.
 */
@RestController
@RequestMapping("/api/rsvp/{token}")
@Tag(name = "RSVP", description = "A guest's reply through their private invitation link (no login)")
public class RsvpController {

    private final RsvpService rsvpService;
    private final FixedWindowLimiter views;
    private final FixedWindowLimiter replies;

    public RsvpController(RsvpService rsvpService, RsvpProperties properties, Clock clock) {
        this.rsvpService = rsvpService;
        this.views = new FixedWindowLimiter(properties.maxViews(), properties.window(), clock);
        this.replies = new FixedWindowLimiter(properties.maxReplies(), properties.window(), clock);
    }

    @GetMapping
    @Operation(summary = "The invitation and the guest's current reply")
    public ApiResponse<RsvpPageDto> view(@PathVariable String token, HttpServletRequest http,
                                         HttpServletResponse response) {
        limit(views, http, response);
        return ApiResponse.ok(rsvpService.view(token));
    }

    @PostMapping
    @Operation(summary = "Reply or change the reply (ATTENDING or DECLINED) until replies close")
    public ApiResponse<RsvpPageDto> reply(@PathVariable String token, @Valid @RequestBody RsvpRequest request,
                                          HttpServletRequest http, HttpServletResponse response) {
        limit(replies, http, response);
        RsvpPageDto page = rsvpService.reply(token, request);
        return ApiResponse.ok(page, page.response() == RsvpResponse.ATTENDING
                ? "Thank you! Your host knows you are coming."
                : "Thank you for letting your host know.");
    }

    @GetMapping("/calendar.ics")
    @Operation(summary = "The event as a calendar file (.ics); lang=hi for Hindi labels")
    public ResponseEntity<byte[]> calendar(@PathVariable String token, @RequestParam(required = false) String lang,
                                           HttpServletRequest http, HttpServletResponse response) {
        limit(views, http, response);
        String language = lang != null ? lang : http.getLocale().getLanguage();
        return CalendarController.file(rsvpService.calendarFile(token, language), "invitation.ics");
    }

    private static void limit(FixedWindowLimiter limiter, HttpServletRequest http, HttpServletResponse response) {
        String key = http.getRemoteAddr();
        if (!limiter.tryAcquire(key)) {
            long seconds = limiter.retryAfterSeconds(key);
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(seconds));
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS",
                    "Too many requests from your network. Try again in about "
                            + Math.max(1, (seconds + 59) / 60) + " minute(s).");
        }
    }
}
