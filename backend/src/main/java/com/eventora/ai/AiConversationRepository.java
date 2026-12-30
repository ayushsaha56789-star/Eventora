package com.eventora.ai;

import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface AiConversationRepository extends JpaRepository<AiConversation, Long> {

    /** The customer's newest conversations first, with the event each is about. */
    @EntityGraph(attributePaths = "event")
    List<AiConversation> findTop50ByUserIdOrderByLastMessageAtDescIdDesc(Long userId);

    @EntityGraph(attributePaths = "event")
    Optional<AiConversation> findByIdAndUserId(Long id, Long userId);

    /** Locks the conversation until the transaction ends, so two answers saved at once both count. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from AiConversation c where c.id = :id and c.user.id = :userId")
    Optional<AiConversation> lockByIdAndUserId(@Param("id") Long id, @Param("userId") Long userId);

    /** Deletes one of the customer's conversations; the database deletes its messages. 0 when there is none. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from AiConversation c where c.id = :id and c.user.id = :userId")
    int deleteOwned(@Param("id") Long id, @Param("userId") Long userId);

    /**
     * Deletes the customer's conversations beyond the newest {@code keep}; the database deletes
     * their messages. Runs after the newest was saved and flushed.
     */
    @Modifying(flushAutomatically = true)
    @Query(value = """
            DELETE FROM ai_conversations WHERE user_id = :userId AND id NOT IN (
              SELECT id FROM ai_conversations WHERE user_id = :userId
              ORDER BY last_message_at DESC, id DESC LIMIT :keep)
            """, nativeQuery = true)
    int deleteBeyondNewest(@Param("userId") Long userId, @Param("keep") int keep);

    /** The events among {@code eventIds} that the customer is still an accepted member of. */
    @Query("""
            select m.event.id from EventMember m
            where m.user.id = :userId and m.event.id in :eventIds
              and m.status = com.eventora.event.MemberStatus.ACCEPTED
            """)
    Set<Long> acceptedEventIds(@Param("userId") Long userId, @Param("eventIds") Collection<Long> eventIds);

    // ------------------------------------------------------------------ daily count (ai_usage)

    /**
     * Takes one of today's model answers for the customer: 1 if taken, 0 when {@code limit} are
     * already used. One statement, so two requests at once can't both take the last one.
     */
    @Transactional
    @Modifying
    @Query(value = """
            INSERT INTO ai_usage (user_id, day, used) VALUES (:userId, :day, 1)
            ON CONFLICT (user_id, day) DO UPDATE SET used = ai_usage.used + 1 WHERE ai_usage.used < :limit
            """, nativeQuery = true)
    int reserveAnswer(@Param("userId") Long userId, @Param("day") LocalDate day, @Param("limit") int limit);

    /** Gives an answer back when the model sent none. */
    @Transactional
    @Modifying
    @Query(value = "UPDATE ai_usage SET used = used - 1 WHERE user_id = :userId AND day = :day AND used > 0",
            nativeQuery = true)
    int releaseAnswer(@Param("userId") Long userId, @Param("day") LocalDate day);

    @Query(value = "SELECT COALESCE((SELECT used FROM ai_usage WHERE user_id = :userId AND day = :day), 0)",
            nativeQuery = true)
    int answersUsed(@Param("userId") Long userId, @Param("day") LocalDate day);
}
