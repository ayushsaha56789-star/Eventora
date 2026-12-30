package com.eventora.event;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EventRepository extends JpaRepository<Event, Long> {

    long countByOwnerId(Long ownerId);

    /** The owner's first demo event, for the demo data. */
    Optional<Event> findFirstByOwnerIdAndDemoTrueOrderByIdAsc(Long ownerId);
}
