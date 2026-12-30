package com.eventora.event;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface EventRepository extends JpaRepository<Event, Long> {

    /**
     * First key of the owner lock below, so it never meets another feature's advisory lock.
     * In use: 7001 here, 7002 in FavouriteRepository.
     */
    int OWNER_LOCK_SPACE = 7001;

    long countByOwnerId(Long ownerId);

    /**
     * Waits until no other transaction holds this owner's event lock, then holds it until this
     * transaction ends. Taken before counting against {@link EventService#MAX_EVENTS}, so parallel
     * requests from one account count one after the other. Ids above 2^31 share a key with a
     * smaller one, which only means they wait for each other. Always returns 1.
     */
    @Query(value = "SELECT 1 FROM pg_advisory_xact_lock(" + OWNER_LOCK_SPACE
            + ", cast(mod(:ownerId, 2147483647) as integer))", nativeQuery = true)
    int lockOwner(Long ownerId);

    /** The owner's first demo event, for the demo data. */
    Optional<Event> findFirstByOwnerIdAndDemoTrueOrderByIdAsc(Long ownerId);
}
