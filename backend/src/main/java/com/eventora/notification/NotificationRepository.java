package com.eventora.notification;

import java.time.Instant;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    Page<Notification> findByUserId(Long userId, Pageable pageable);

    Optional<Notification> findByIdAndUserId(Long id, Long userId);

    long countByUserIdAndReadAtIsNull(Long userId);

    boolean existsByUserIdAndBookingIdAndTypeAndReadAtIsNull(Long userId, Long bookingId, NotificationType type);

    boolean existsByUserIdAndTypeAndLinkAndReadAtIsNull(Long userId, NotificationType type, String link);

    @Modifying(flushAutomatically = true)
    @Query("update Notification n set n.readAt = :now where n.userId = :userId and n.readAt is null")
    int markAllRead(Long userId, Instant now);

    @Modifying(flushAutomatically = true)
    @Query("""
            update Notification n set n.readAt = :now
            where n.userId = :userId and n.bookingId = :bookingId and n.type = :type and n.readAt is null
            """)
    int markReadForBooking(Long userId, Long bookingId, NotificationType type, Instant now);
}
