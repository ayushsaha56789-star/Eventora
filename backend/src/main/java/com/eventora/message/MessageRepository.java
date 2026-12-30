package com.eventora.message;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface MessageRepository extends JpaRepository<Message, Long> {

    @Query("select m from Message m join fetch m.sender where m.booking.id = :bookingId order by m.createdAt desc, m.id desc")
    List<Message> findLatest(Long bookingId, Limit limit);

    /** Messages this user sent in the booking. */
    long countByBookingIdAndSenderId(Long bookingId, Long senderId);

    /** Marks the other party's messages in a booking as read by {@code readerId}. */
    @Modifying(flushAutomatically = true, clearAutomatically = false)
    @Query("""
            update Message m set m.readAt = :now
            where m.booking.id = :bookingId and m.sender.id <> :readerId and m.readAt is null
            """)
    int markRead(Long bookingId, Long readerId, Instant now);

    /** Unread messages per booking for {@code readerId} (messages they did not send). */
    @Query("""
            select m.booking.id as bookingId, count(m) as unread from Message m
            where m.booking.id in :bookingIds and m.sender.id <> :readerId and m.readAt is null
            group by m.booking.id
            """)
    List<UnreadCount> countUnread(Collection<Long> bookingIds, Long readerId);

    interface UnreadCount {
        Long getBookingId();

        Long getUnread();
    }
}
