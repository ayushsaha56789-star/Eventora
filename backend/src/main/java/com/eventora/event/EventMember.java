package com.eventora.event;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A person on an event: the OWNER (the event's creator, made with the event), or someone the
 * owner invited by email as EDITOR or VIEWER. An invitation has a private link; only the SHA-256
 * of its code is kept ({@link #inviteTokenHash}). {@code user} is set once someone accepts.
 */
@Getter
@Setter
@Entity
@Table(name = "event_members")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class EventMember extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false)
    private Event event;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(name = "invite_email", length = 254)
    private String inviteEmail;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MemberRole role;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MemberStatus status = MemberStatus.ACCEPTED;

    /** SHA-256 of the link code, as 64 lowercase hex characters; kept after an answer, replaced by a new link. */
    @Column(name = "invite_token_hash", length = 64)
    private String inviteTokenHash;

    @Column(name = "invited_at")
    private Instant invitedAt;

    @Column(name = "invite_expires_at")
    private Instant inviteExpiresAt;

    @Column(name = "responded_at")
    private Instant respondedAt;

    public static EventMember owner(Event event) {
        EventMember member = new EventMember();
        member.event = event;
        member.user = event.getOwner();
        member.role = MemberRole.OWNER;
        member.status = MemberStatus.ACCEPTED;
        return member;
    }

    /** A new invitation for {@code email} (already normalised); give it a link with {@link #newLink}. */
    public static EventMember invitation(Event event, String email, MemberRole role) {
        EventMember member = new EventMember();
        member.event = event;
        member.inviteEmail = email;
        member.role = role;
        member.status = MemberStatus.INVITED;
        return member;
    }

    /** Opens the invitation again with a new link; the old link stops working. */
    public void newLink(String tokenHash, Instant now, Instant expiresAt) {
        this.status = MemberStatus.INVITED;
        this.inviteTokenHash = tokenHash;
        this.invitedAt = now;
        this.inviteExpiresAt = expiresAt;
        this.respondedAt = null;
    }

    public void accept(User account, Instant now) {
        this.user = account;
        this.status = MemberStatus.ACCEPTED;
        this.respondedAt = now;
    }

    public void decline(Instant now) {
        this.status = MemberStatus.DECLINED;
        this.respondedAt = now;
    }

    public boolean isOwner() {
        return role == MemberRole.OWNER;
    }
}
