package com.eventora.guest;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** What guests see on their RSVP page. One per event, and optional. */
@Getter
@Setter
@Entity
@Table(name = "invitations")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Invitation extends BaseEntity {

    public static final String DEFAULT_TEMPLATE = "classic";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false, updatable = false)
    private Event event;

    @Column(name = "template_code", nullable = false, length = 30)
    private String templateCode = DEFAULT_TEMPLATE;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(name = "host_names", length = 120)
    private String hostNames;

    @Column(length = 1000)
    private String message;

    @Column(name = "venue_text", length = 300)
    private String venueText;

    @Column(name = "dress_code", length = 120)
    private String dressCode;

    @Column(name = "rsvp_deadline")
    private LocalDate rsvpDeadline;

    @Column(name = "collect_dietary", nullable = false)
    private boolean collectDietary = true;

    @Version
    @Column(nullable = false)
    private long version;

    public Invitation(Event event) {
        this.event = event;
    }
}
