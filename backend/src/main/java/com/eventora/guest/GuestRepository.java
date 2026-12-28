package com.eventora.guest;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GuestRepository extends JpaRepository<Guest, Long> {

    List<Guest> findByEventId(Long eventId);

    Optional<Guest> findByIdAndEventId(Long id, Long eventId);

    long countByEventId(Long eventId);

    /** The guest behind an RSVP link, with the event and its type. */
    @EntityGraph(attributePaths = {"event", "event.eventCategory", "event.owner"})
    Optional<Guest> findByRsvpToken(String rsvpToken);
}
