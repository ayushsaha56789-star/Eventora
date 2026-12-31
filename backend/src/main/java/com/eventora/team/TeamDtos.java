package com.eventora.team;

import com.eventora.common.validation.PlainText;
import com.eventora.event.EventDtos.EventTypeDto;
import com.eventora.event.MemberRole;
import com.eventora.event.MemberStatus;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Requests and responses for planning an event together (frontend: core/api/team.models.ts). */
public final class TeamDtos {

    private TeamDtos() {
    }

    // ------------------------------------------------------------------ members

    /**
     * One person on the event. {@code email} goes to the owner, and to each member for their own
     * row. {@code inviteToken} is the private link code: it is only in the answer that made it
     * (a new invitation or a new link), because the server keeps only its hash.
     */
    public record MemberDto(Long id, MemberRole role, MemberStatus status, String name, String email, boolean you,
                            Instant invitedAt, Instant respondedAt, String inviteToken, Instant inviteExpiresAt) {
    }

    /** {@code canManage}: the owner, while the event is being planned. The limit counts the owner too. */
    public record TeamDto(Long eventId, MemberRole myRole, Long myMemberId, boolean canManage, int memberLimit,
                          List<MemberDto> members) {
    }

    public record InviteRequest(
            @NotBlank(message = "Enter an email address.")
            @Email(message = "Enter a valid email address.")
            @Size(max = 254, message = "An email address has at most 254 characters.") @PlainText(lines = false)
            String email,
            @NotNull(message = "Choose a role.") MemberRole role) {
    }

    public record RoleRequest(@NotNull(message = "Choose a role.") MemberRole role) {
    }

    // ------------------------------------------------------------------ the invitation link

    public enum ClosedReason {
        ACCEPTED,
        DECLINED,
        EXPIRED,
        EVENT_CLOSED
    }

    public record InviteEventDto(String title, EventTypeDto eventType, String customCategoryName, LocalDate eventDate,
                                 String city, boolean demo) {
    }

    /**
     * What the private link shows, also before signing in. {@code inviteEmail} is masked
     * ({@code as***@example.com}); {@code expiresAt} is set only while the invitation is open.
     */
    public record InvitePreviewDto(InviteEventDto event, String invitedBy, MemberRole role, String inviteEmail,
                                   MemberStatus status, boolean open, ClosedReason closedReason, Instant expiresAt) {
    }

    public record InviteAcceptedDto(Long eventId, MemberRole role) {
    }
}
