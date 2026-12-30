package com.eventora.ai;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AiMessageRepository extends JpaRepository<AiMessage, Long> {

    List<AiMessage> findByConversationIdOrderByIdAsc(Long conversationId);

    /** The latest messages, newest first: what the model is shown of the conversation so far. */
    List<AiMessage> findTop10ByConversationIdOrderByIdDesc(Long conversationId);

    /** A message in one of the customer's own conversations, with the conversation and its event. */
    @Query("""
            select m from AiMessage m
              join fetch m.conversation c
              left join fetch c.event
            where m.id = :id and c.user.id = :userId
            """)
    Optional<AiMessage> findOwned(@Param("id") Long id, @Param("userId") Long userId);

    /** Marks a checklist answer as added; 0 when it already was. */
    @Modifying(flushAutomatically = true)
    @Query("update AiMessage m set m.appliedAt = :at where m.id = :id and m.appliedAt is null")
    int markApplied(@Param("id") Long id, @Param("at") Instant at);
}
