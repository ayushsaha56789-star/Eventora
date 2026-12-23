package com.eventora.notification.email;

import com.eventora.notification.EmailState;
import com.eventora.notification.Notification;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.transaction.annotation.Transactional;

/** The notifications table seen as the email queue. Each change is a short transaction of its own. */
public interface NotificationEmailRepository extends Repository<Notification, Long> {

    /** The ids of the notifications due to be emailed, oldest first. */
    @Query("""
            select n.id from Notification n
            where n.emailState = com.eventora.notification.EmailState.PENDING and n.emailNextAt <= :now
            order by n.emailNextAt, n.id
            """)
    List<Long> findDue(Instant now, Limit limit);

    Optional<Notification> findById(Long id);

    /**
     * Takes one for sending: counts the attempt and moves it out of reach until {@code leaseUntil}, so a
     * second copy of the job (or the next run) leaves it alone. If sending never finishes (the server
     * stopped), it is due again after that. 0 when it was taken already.
     */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            update Notification n set n.emailAttempts = n.emailAttempts + 1, n.emailNextAt = :leaseUntil
            where n.id = :id and n.emailState = com.eventora.notification.EmailState.PENDING and n.emailNextAt <= :now
            """)
    int claim(Long id, Instant now, Instant leaseUntil);

    /** Records how it went: sent, skipped, failed, or PENDING again to try at {@code nextAt}. */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            update Notification n set n.emailState = :state, n.emailNextAt = :nextAt, n.emailedAt = :emailedAt
            where n.id = :id and n.emailState = com.eventora.notification.EmailState.PENDING
            """)
    int finish(Long id, EmailState state, Instant nextAt, Instant emailedAt);
}
