package com.eventora.team;

import com.eventora.common.exception.ApiException;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.event.EventMember;
import com.eventora.event.EventMemberRepository;
import com.eventora.event.MemberRole;
import com.eventora.event.MemberStatus;
import com.eventora.team.TeamDtos.InviteRequest;
import com.eventora.team.TeamDtos.MemberDto;
import com.eventora.team.TeamDtos.RoleRequest;
import com.eventora.team.TeamDtos.TeamDto;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The people on an event. Every accepted member sees the team; only the owner invites people,
 * changes roles, makes new links and removes people, and only while the event is being planned.
 * A member may leave at any time. Changes take the event's row lock first ({@link EventAccess#lock}),
 * so the member limit holds when two invitations are sent at once.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class TeamService {

    /** Everyone on an event except declined invitations, the owner included. */
    public static final int MAX_MEMBERS = 20;
    public static final Duration INVITE_VALID_FOR = Duration.ofDays(14);

    private final EventAccess access;
    private final EventMemberRepository members;
    private final Clock clock;

    @Transactional(readOnly = true)
    public TeamDto team(Long userId, Long eventId) {
        EventMember me = access.member(userId, eventId);
        boolean canManage = me.isOwner() && EventAccess.isOpen(me.getEvent());
        return new TeamDto(eventId, me.getRole(), me.getId(), canManage, MAX_MEMBERS,
                members.findAllOfEvent(eventId).stream().map(m -> member(m, me, null)).toList());
    }

    /**
     * Invites someone by email. A declined invitation for the same address is opened again with
     * the new role. The answer carries the link code; it is not shown again.
     */
    public MemberDto invite(Long userId, Long eventId, InviteRequest request) {
        EventMember me = manager(userId, eventId);
        MemberRole role = inviteRole(request.role());
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (email.equals(me.getUser().getEmail())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "CANNOT_INVITE_SELF", "You are already on this event.");
        }
        Optional<EventMember> earlier = members.findByEventAndInviteEmail(eventId, email);
        if (earlier.filter(m -> m.getStatus() != MemberStatus.DECLINED).isPresent()
                || members.existsAcceptedWithEmail(eventId, email)) {
            throw memberExists();
        }
        requireRoom(eventId);
        EventMember member = earlier.orElseGet(() -> EventMember.invitation(me.getEvent(), email, role));
        member.setRole(role);
        String token = newLink(member);
        members.saveAndFlush(member);
        return member(member, me, token);
    }

    public MemberDto changeRole(Long userId, Long eventId, Long memberId, RoleRequest request) {
        EventMember me = manager(userId, eventId);
        EventMember target = lockMember(eventId, memberId);
        if (target.isOwner()) {
            throw ownerRoleFixed();
        }
        target.setRole(inviteRole(request.role()));
        members.flush();
        return member(target, me, null);
    }

    /**
     * The owner removes someone or cancels an invitation, while the event is being planned. A
     * member removes their own row to leave, at any time. Their votes go with them; options they
     * added and expenses they paid keep their name.
     */
    public void remove(Long userId, Long eventId, Long memberId) {
        EventMember me = access.member(userId, eventId);
        access.lock(me.getEvent());
        EventMember target = lockMember(eventId, memberId);
        if (target.getId().equals(me.getId())) {
            if (me.isOwner()) {
                throw ApiException.conflict("OWNER_CANNOT_LEAVE",
                        "The organiser can't leave their own event. Delete the event instead.");
            }
        } else {
            requireOwner(me);
            EventAccess.requireOpen(me.getEvent());
        }
        members.delete(target);
        members.flush();
    }

    /**
     * A new link for an invitation that hasn't been accepted (open, expired or declined). A
     * declined one is opened again, if there is room. The old link stops working.
     */
    public MemberDto renewLink(Long userId, Long eventId, Long memberId) {
        EventMember me = manager(userId, eventId);
        EventMember target = lockMember(eventId, memberId);
        if (target.isOwner() || target.getStatus() == MemberStatus.ACCEPTED) {
            throw ApiException.conflict("INVITE_CLOSED", "This person has already joined the event.");
        }
        if (target.getStatus() == MemberStatus.DECLINED) {
            requireRoom(eventId);
        }
        String token = newLink(target);
        members.flush();
        return member(target, me, token);
    }

    // ------------------------------------------------------------------ helpers

    /** The owner's membership, with the event locked, while the event is being planned. */
    private EventMember manager(Long userId, Long eventId) {
        EventMember me = access.member(userId, eventId);
        access.lock(me.getEvent());
        requireOwner(me);
        EventAccess.requireOpen(me.getEvent());
        return me;
    }

    private static void requireOwner(EventMember me) {
        if (!me.isOwner()) {
            throw ApiException.forbidden("EVENT_OWNER_ONLY", "Only the event's owner can manage its people.");
        }
    }

    private EventMember lockMember(Long eventId, Long memberId) {
        return members.lockByIdAndEventId(memberId, eventId).orElseThrow(() -> ApiException.notFound("Member"));
    }

    private void requireRoom(Long eventId) {
        if (members.countByEventIdAndStatusNot(eventId, MemberStatus.DECLINED) >= MAX_MEMBERS) {
            throw ApiException.conflict("MEMBERS_LIMIT",
                    "An event can have up to " + MAX_MEMBERS + " people, the organiser included.");
        }
    }

    private String newLink(EventMember member) {
        String token = InviteTokens.next();
        Instant now = clock.instant();
        member.newLink(InviteTokens.hash(token), now, now.plus(INVITE_VALID_FOR));
        return token;
    }

    private static MemberRole inviteRole(MemberRole role) {
        if (role == MemberRole.OWNER) {
            throw ApiException.invalidFields(Map.of("role", "Choose Editor or Viewer."));
        }
        return role;
    }

    static ApiException memberExists() {
        return ApiException.conflict("MEMBER_EXISTS", "This person is already on the event or invited.");
    }

    static ApiException ownerRoleFixed() {
        return ApiException.conflict("OWNER_ROLE_FIXED", "The organiser's role can't be changed.");
    }

    /** {@code me} is the member asking; {@code token} is set only in the answer that made the link. */
    private static MemberDto member(EventMember m, EventMember me, String token) {
        boolean you = m.getId().equals(me.getId());
        boolean joined = m.getStatus() == MemberStatus.ACCEPTED && m.getUser() != null;
        String email = me.isOwner() || you ? (joined ? m.getUser().getEmail() : m.getInviteEmail()) : null;
        return new MemberDto(m.getId(), m.getRole(), m.getStatus(), joined ? m.getUser().getFullName() : null, email,
                you, m.getInvitedAt(), m.getRespondedAt(), token,
                m.getStatus() == MemberStatus.INVITED ? m.getInviteExpiresAt() : null);
    }

    /** The team page of an event. */
    static String teamLink(Event event) {
        return "/app/events/" + event.getId() + "/team";
    }
}
