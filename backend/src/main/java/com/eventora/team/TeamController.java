package com.eventora.team;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.team.TeamDtos.InviteRequest;
import com.eventora.team.TeamDtos.MemberDto;
import com.eventora.team.TeamDtos.RoleRequest;
import com.eventora.team.TeamDtos.TeamDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The people planning an event. Customers only, like the rest of /api/events (see SecurityConfig). */
@RestController
@RequestMapping("/api/events/{id}/members")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Team", description = "Inviting people to plan an event, their roles, and leaving")
public class TeamController {

    private final TeamService teamService;

    @GetMapping
    @Operation(summary = "Everyone on the event: the owner, members and open invitations")
    public ApiResponse<TeamDto> team(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(teamService.team(user.id(), id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Invite someone by email (owner); the answer has the private link code, shown once")
    public ApiResponse<MemberDto> invite(AuthUser user, @PathVariable Long id, @Valid @RequestBody InviteRequest request) {
        return ApiResponse.ok(teamService.invite(user.id(), id, request),
                "Invitation made. Share the link with them.");
    }

    @PatchMapping("/{memberId}")
    @Operation(summary = "Change someone's role to EDITOR or VIEWER (owner)")
    public ApiResponse<MemberDto> changeRole(AuthUser user, @PathVariable Long id, @PathVariable Long memberId,
                                             @Valid @RequestBody RoleRequest request) {
        return ApiResponse.ok(teamService.changeRole(user.id(), id, memberId, request), "Role changed.");
    }

    @DeleteMapping("/{memberId}")
    @Operation(summary = "Remove someone or cancel an invitation (owner), or leave the event (your own row)")
    public ApiResponse<Void> remove(AuthUser user, @PathVariable Long id, @PathVariable Long memberId) {
        teamService.remove(user.id(), id, memberId);
        return ApiResponse.ok(null, "Removed from the event.");
    }

    @PostMapping("/{memberId}/link")
    @Operation(summary = "A new private link for an invitation not yet accepted (owner); the old link stops working")
    public ApiResponse<MemberDto> renewLink(AuthUser user, @PathVariable Long id, @PathVariable Long memberId) {
        return ApiResponse.ok(teamService.renewLink(user.id(), id, memberId),
                "New link made. The old link no longer works.");
    }
}
