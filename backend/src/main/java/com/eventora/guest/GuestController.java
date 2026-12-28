package com.eventora.guest;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.guest.GuestDtos.BulkGuestsRequest;
import com.eventora.guest.GuestDtos.GuestDto;
import com.eventora.guest.GuestDtos.GuestListDto;
import com.eventora.guest.GuestDtos.GuestRequest;
import com.eventora.guest.GuestDtos.HostReplyRequest;
import com.eventora.guest.GuestDtos.InvitationDto;
import com.eventora.guest.GuestDtos.InvitationRequest;
import com.eventora.guest.GuestDtos.InvitedRequest;
import com.eventora.guest.GuestDtos.RsvpSummaryDto;
import com.eventora.event.EventAccess;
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

/** An event's guest list and invitation. Customers only, like the rest of /api/events (see SecurityConfig). */
@RestController
@RequestMapping("/api/events/{id}")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Guests", description = "An event's guest list, RSVP links and invitation")
public class GuestController {

    private final GuestService guestService;
    private final EventAccess access;

    @GetMapping("/guests")
    @Operation(summary = "Guests by name with RSVP counts; RSVP links only for members who can edit")
    public ApiResponse<GuestListDto> list(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(guestService.list(user.id(), id));
    }

    @GetMapping("/guests/summary")
    @Operation(summary = "Just the RSVP counts")
    public ApiResponse<RsvpSummaryDto> summary(AuthUser user, @PathVariable Long id) {
        access.member(user.id(), id);
        return ApiResponse.ok(guestService.summary(id));
    }

    @PostMapping("/guests")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a guest (a person or a family) with a private RSVP link")
    public ApiResponse<GuestDto> add(AuthUser user, @PathVariable Long id, @Valid @RequestBody GuestRequest request) {
        return ApiResponse.ok(guestService.add(user.id(), id, request), "Guest added.");
    }

    @PostMapping("/guests/bulk")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add up to 200 guests at once; none are added if any row is wrong")
    public ApiResponse<GuestListDto> addAll(AuthUser user, @PathVariable Long id,
                                            @Valid @RequestBody BulkGuestsRequest request) {
        return ApiResponse.ok(guestService.addAll(user.id(), id, request),
                "Guests added: " + request.guests().size() + ".");
    }

    @PutMapping("/guests/{guestId}")
    @Operation(summary = "Replace a guest's details (the reply is kept)")
    public ApiResponse<GuestDto> update(AuthUser user, @PathVariable Long id, @PathVariable Long guestId,
                                        @Valid @RequestBody GuestRequest request) {
        return ApiResponse.ok(guestService.update(user.id(), id, guestId, request), "Guest updated.");
    }

    @DeleteMapping("/guests/{guestId}")
    @Operation(summary = "Remove a guest; their RSVP link stops working")
    public ApiResponse<Void> delete(AuthUser user, @PathVariable Long id, @PathVariable Long guestId) {
        guestService.delete(user.id(), id, guestId);
        return ApiResponse.ok(null, "Guest removed.");
    }

    @PostMapping("/guests/{guestId}/new-link")
    @Operation(summary = "Give the guest a new RSVP link; the old one stops working")
    public ApiResponse<GuestDto> newLink(AuthUser user, @PathVariable Long id, @PathVariable Long guestId) {
        return ApiResponse.ok(guestService.newLink(user.id(), id, guestId),
                "New link made. The old link no longer works.");
    }

    @PutMapping("/guests/{guestId}/rsvp")
    @Operation(summary = "Record a guest's reply for them (PENDING clears it)")
    public ApiResponse<GuestDto> recordReply(AuthUser user, @PathVariable Long id, @PathVariable Long guestId,
                                             @Valid @RequestBody HostReplyRequest request) {
        return ApiResponse.ok(guestService.recordReply(user.id(), id, guestId, request), "Reply saved.");
    }

    @PutMapping("/guests/{guestId}/invited")
    @Operation(summary = "Mark the invitation as sent or not sent")
    public ApiResponse<GuestDto> setInvited(AuthUser user, @PathVariable Long id, @PathVariable Long guestId,
                                            @Valid @RequestBody InvitedRequest request) {
        return ApiResponse.ok(guestService.setInvited(user.id(), id, guestId, request.invited()));
    }

    @GetMapping("/invitation")
    @Operation(summary = "The invitation guests see; defaults from the event until saved")
    public ApiResponse<InvitationDto> invitation(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(guestService.invitation(user.id(), id));
    }

    @PutMapping("/invitation")
    @Operation(summary = "Save the invitation")
    public ApiResponse<InvitationDto> saveInvitation(AuthUser user, @PathVariable Long id,
                                                     @Valid @RequestBody InvitationRequest request) {
        return ApiResponse.ok(guestService.saveInvitation(user.id(), id, request), "Invitation saved.");
    }
}
