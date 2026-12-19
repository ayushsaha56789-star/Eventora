package com.eventora.event;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface EventMemberRepository extends JpaRepository<EventMember, Long> {

    /** The user's accepted membership of an event, with the event and its type loaded. */
    @Query("""
            select m from EventMember m
              join fetch m.event e
              join fetch e.eventCategory
            where e.id = :eventId and m.user.id = :userId and m.status = :status
            """)
    Optional<EventMember> findByEventAndUser(Long eventId, Long userId, MemberStatus status);

    /** Every event the user has joined with the given status, soonest first. */
    @Query("""
            select m from EventMember m
              join fetch m.event e
              join fetch e.eventCategory
            where m.user.id = :userId and m.status = :status
            order by e.eventDate asc, e.id asc
            """)
    List<EventMember> findByUser(Long userId, MemberStatus status);

    /** Bulk delete; clears the persistence context so no stale member is flushed afterwards. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from EventMember m where m.event.id = :eventId")
    void deleteAllOfEvent(Long eventId);
}
