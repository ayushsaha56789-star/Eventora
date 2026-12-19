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
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A person who can see an event. Phase 3 creates only the OWNER row; invitations come in Phase 8. */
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

    @Column(name = "invite_token", length = 64)
    private String inviteToken;

    public static EventMember owner(Event event) {
        EventMember member = new EventMember();
        member.event = event;
        member.user = event.getOwner();
        member.role = MemberRole.OWNER;
        member.status = MemberStatus.ACCEPTED;
        return member;
    }
}
