package com.eventora.team;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.web.FixedWindowLimiter;
import com.eventora.config.RsvpProperties;
import com.eventora.team.TeamDtos.InviteAcceptedDto;
import com.eventora.team.TeamDtos.InvitePreviewDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The private invitation link. Seeing and declining it needs no account (see SecurityConfig);
 * accepting needs a customer account. Requests are limited per client address
 * ({@code eventora.rsvp.*}, counted apart from RSVP links) so links can't practically be guessed.
 */
@RestController
@RequestMapping("/api/events/invites/{token}")
@Tag(name = "Invitations", description = "Answering an invitation to plan an event")
public class InviteController {

    private final InviteService inviteService;
    private final FixedWindowLimiter views;
    private final FixedWindowLimiter answers;

    public InviteController(InviteService inviteService, RsvpProperties properties, Clock clock) {
        this.inviteService = inviteService;
        this.views = new FixedWindowLimiter(properties.maxViews(), properties.window(), clock);
        this.answers = new FixedWindowLimiter(properties.maxReplies(), properties.window(), clock);
    }

    @GetMapping
    @Operation(summary = "What the invitation is for, and whether it can still be answered (no login)")
    public ApiResponse<InvitePreviewDto> preview(@PathVariable String token, HttpServletRequest http,
                                                 HttpServletResponse response) {
        views.acquireOrThrow(http, response);
        return ApiResponse.ok(inviteService.preview(token));
    }

    @PostMapping("/accept")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Join the event, with the customer account the invitation was sent to")
    public ApiResponse<InviteAcceptedDto> accept(AuthUser user, @PathVariable String token, HttpServletRequest http,
                                                 HttpServletResponse response) {
        answers.acquireOrThrow(http, response);
        return ApiResponse.ok(inviteService.accept(user.id(), token), "Welcome! You can now help plan this event.");
    }

    @PostMapping("/decline")
    @Operation(summary = "Say no to the invitation (no login); the organiser is told")
    public ApiResponse<InvitePreviewDto> decline(@PathVariable String token, HttpServletRequest http,
                                                 HttpServletResponse response) {
        answers.acquireOrThrow(http, response);
        return ApiResponse.ok(inviteService.decline(token), "Thank you for letting the organiser know.");
    }
}
