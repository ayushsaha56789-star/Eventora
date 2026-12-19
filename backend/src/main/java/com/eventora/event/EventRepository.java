package com.eventora.event;

import org.springframework.data.jpa.repository.JpaRepository;

public interface EventRepository extends JpaRepository<Event, Long> {

    long countByOwnerId(Long ownerId);
}
