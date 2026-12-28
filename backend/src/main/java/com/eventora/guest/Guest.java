package com.eventora.guest;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * An invited party: one person or a family ({@code partySize} people). The guest answers through
 * their own link ({@code rsvpToken}); the host can also record an answer for them.
 */
@Getter
@Setter
@Entity
@Table(name = "guests")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Guest extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false, updatable = false)
    private Event event;

    @Column(nullable = false, length = 120)
    private String name;

    /** Digits only, with the country code, for a wa.me link. */
    @Column(length = 15)
    private String phone;

    @Column(length = 254)
    private String email;

    @Column(name = "group_label", length = 60)
    private String groupLabel;

    @Column(name = "party_size", nullable = false)
    private int partySize = 1;

    @Column(name = "rsvp_token", nullable = false, length = 64)
    private String rsvpToken;

    @Setter(AccessLevel.NONE)
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private RsvpResponse response = RsvpResponse.PENDING;

    @Setter(AccessLevel.NONE)
    @Column(name = "attendee_count")
    private Integer attendeeCount;

    @Setter(AccessLevel.NONE)
    @Enumerated(EnumType.STRING)
    @Column(length = 12)
    private Dietary dietary;

    @Setter(AccessLevel.NONE)
    @Column(name = "rsvp_note", length = 500)
    private String rsvpNote;

    @Setter(AccessLevel.NONE)
    @Column(name = "responded_at")
    private Instant respondedAt;

    @Column(name = "invited_at")
    private Instant invitedAt;

    @Version
    @Column(nullable = false)
    private long version;

    public Guest(Event event, String rsvpToken) {
        this.event = event;
        this.rsvpToken = rsvpToken;
    }

    /**
     * Records a reply. Attending needs a count (checked by the caller against the party size);
     * declining or resetting to PENDING clears the count and dietary choice, as the database expects.
     */
    public void reply(RsvpResponse response, Integer attendees, Dietary dietary, String note, Instant now) {
        this.response = response;
        boolean attending = response == RsvpResponse.ATTENDING;
        this.attendeeCount = attending ? attendees : null;
        this.dietary = attending ? dietary : null;
        this.rsvpNote = response == RsvpResponse.PENDING ? null : note;
        this.respondedAt = response == RsvpResponse.PENDING ? null : now;
    }
}
