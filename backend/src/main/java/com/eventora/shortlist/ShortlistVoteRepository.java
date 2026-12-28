package com.eventora.shortlist;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ShortlistVoteRepository extends JpaRepository<ShortlistVote, Long> {

    /** Every vote on the event's options, with the voters' accounts, in the order they were given. */
    @Query("""
            select v from ShortlistVote v
              join fetch v.member m
              left join fetch m.user
            where v.item.event.id = :eventId
            order by v.id
            """)
    List<ShortlistVote> findAllOfEvent(Long eventId);

    @Query("""
            select v from ShortlistVote v
              join fetch v.member m
              left join fetch m.user
            where v.item.id = :itemId
            order by v.id
            """)
    List<ShortlistVote> findAllOfItem(Long itemId);

    Optional<ShortlistVote> findByItemIdAndMemberId(Long itemId, Long memberId);
}
