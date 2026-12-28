package com.eventora.event;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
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

    /** Everyone on an event (the owner, members and invitations), in the order they were added. */
    @Query("select m from EventMember m left join fetch m.user where m.event.id = :eventId order by m.id")
    List<EventMember> findAllOfEvent(Long eventId);

    /** The event's accepted members, with their accounts. */
    @Query("""
            select m from EventMember m join fetch m.user
            where m.event.id = :eventId and m.status = com.eventora.event.MemberStatus.ACCEPTED
            order by m.id
            """)
    List<EventMember> findAcceptedOfEvent(Long eventId);

    /** The rows that count towards the member limit: everyone except declined invitations. */
    long countByEventIdAndStatusNot(Long eventId, MemberStatus status);

    /**
     * Locks one row of the event until the transaction ends, so an answer to the invitation and
     * the owner's changes to it run one after the other.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from EventMember m left join fetch m.user where m.id = :id and m.event.id = :eventId")
    Optional<EventMember> lockByIdAndEventId(Long id, Long eventId);

    /** The invitation behind a private link, with its event, type and owner, for showing it. */
    @Query("""
            select m from EventMember m
              join fetch m.event e
              join fetch e.eventCategory
              join fetch e.owner
            where m.inviteTokenHash = :hash
            """)
    Optional<EventMember> findByInviteTokenHash(String hash);

    /** The invitation behind a private link, locked until the transaction ends (accepting, declining). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from EventMember m where m.inviteTokenHash = :hash")
    Optional<EventMember> lockByInviteTokenHash(String hash);

    /** The event's row for an invitation address, whatever its status. {@code email} is lower case. */
    @Query("select m from EventMember m where m.event.id = :eventId and lower(m.inviteEmail) = :email")
    Optional<EventMember> findByEventAndInviteEmail(Long eventId, String email);

    /** True if an account with this email (lower case) has joined the event. */
    @Query("""
            select count(m) > 0 from EventMember m
            where m.event.id = :eventId and m.status = com.eventora.event.MemberStatus.ACCEPTED
              and m.user.email = :email
            """)
    boolean existsAcceptedWithEmail(Long eventId, String email);

    boolean existsByEventIdAndUserId(Long eventId, Long userId);

    /** Bulk delete; clears the persistence context so no stale member is flushed afterwards. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from EventMember m where m.event.id = :eventId")
    void deleteAllOfEvent(Long eventId);
}
