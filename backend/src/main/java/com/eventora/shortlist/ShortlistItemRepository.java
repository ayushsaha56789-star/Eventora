package com.eventora.shortlist;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface ShortlistItemRepository extends JpaRepository<ShortlistItem, Long> {

    /** The event's options, oldest first, with what the page shows of each vendor and package. */
    @Query("""
            select i from ShortlistItem i
              join fetch i.vendorProfile v
              join fetch v.primaryCategory
              join fetch v.user
              left join fetch i.servicePackage p
              left join fetch p.service
            where i.event.id = :eventId
            order by i.id
            """)
    List<ShortlistItem> findAllOfEvent(Long eventId);

    long countByEventId(Long eventId);

    boolean existsByEventIdAndVendorProfileIdAndServicePackageIsNull(Long eventId, Long vendorProfileId);

    boolean existsByEventIdAndVendorProfileIdAndServicePackageId(Long eventId, Long vendorProfileId, Long packageId);

    /** Locks one option until the transaction ends, so votes on it and removing it run one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from ShortlistItem i where i.id = :id and i.event.id = :eventId")
    Optional<ShortlistItem> lockByIdAndEventId(Long id, Long eventId);
}
