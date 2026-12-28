package com.eventora.shortlist;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.EventMember;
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

/** One member's vote on one option. It goes when the member leaves the event (database cascade). */
@Getter
@Entity
@Table(name = "shortlist_votes")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ShortlistVote extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "shortlist_item_id", nullable = false, updatable = false)
    private ShortlistItem item;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "member_id", nullable = false, updatable = false)
    private EventMember member;

    @Setter
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 4)
    private Vote vote;

    public ShortlistVote(ShortlistItem item, EventMember member, Vote vote) {
        this.item = item;
        this.member = member;
        this.vote = vote;
    }
}
