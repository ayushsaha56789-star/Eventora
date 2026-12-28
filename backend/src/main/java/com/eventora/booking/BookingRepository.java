package com.eventora.booking;

import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface BookingRepository extends JpaRepository<Booking, Long> {

    /**
     * Locks the booking row until the transaction ends, so changes to one booking (status moves,
     * quotations, payments) run one after the other and always see each other's results.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from Booking b where b.id = :id")
    Optional<Booking> lockById(Long id);

    boolean existsByBookingRef(String bookingRef);

    boolean existsByEventId(Long eventId);

    boolean existsByEventIdAndStatusIn(Long eventId, Collection<BookingStatus> statuses);

    long countByEventIdAndStatusIn(Long eventId, Collection<BookingStatus> statuses);

    boolean existsByEventIdAndVendorProfileIdAndServicePackageIdAndStatusIn(Long eventId, Long vendorProfileId,
                                                                            Long packageId,
                                                                            Collection<BookingStatus> statuses);

    boolean existsByEventIdAndVendorProfileIdAndServicePackageIsNullAndStatusIn(Long eventId, Long vendorProfileId,
                                                                                Collection<BookingStatus> statuses);

    /** True if the vendor has a CONFIRMED booking that overlaps [startAt, endAt). */
    @Query("""
            select count(b) > 0 from Booking b
            where b.vendorProfile.id = :vendorProfileId and b.status = :status
              and b.startAt < :endAt and b.endAt > :startAt
            """)
    boolean existsOverlap(Long vendorProfileId, BookingStatus status, Instant startAt, Instant endAt);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Optional<Booking> findWithDetailsById(Long id);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Page<Booking> findByCustomerId(Long customerId, Pageable pageable);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Page<Booking> findByCustomerIdAndStatus(Long customerId, BookingStatus status, Pageable pageable);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Page<Booking> findByCustomerIdAndEventId(Long customerId, Long eventId, Pageable pageable);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Page<Booking> findByCustomerIdAndEventIdAndStatus(Long customerId, Long eventId, BookingStatus status,
                                                      Pageable pageable);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Page<Booking> findByVendorProfileId(Long vendorProfileId, Pageable pageable);

    @EntityGraph(attributePaths = {"event", "event.eventCategory", "customer", "vendorProfile",
            "vendorProfile.primaryCategory", "vendorProfile.user"})
    Page<Booking> findByVendorProfileIdAndStatus(Long vendorProfileId, BookingStatus status, Pageable pageable);

    /** A vendor's bookings with the given status that overlap [from, to), earliest first. */
    @Query("""
            select b from Booking b
            where b.vendorProfile.id = :vendorProfileId and b.status = :status
              and b.startAt < :to and b.endAt > :from
            order by b.startAt asc, b.id asc
            """)
    List<Booking> findInPeriod(Long vendorProfileId, BookingStatus status, Instant from, Instant to);

    /** Per-status totals for one event, for the event overview. */
    @Query("""
            select b.status as status, count(b) as count, sum(b.agreedAmount) as agreed,
                   sum(b.amountPaid - b.amountRefunded) as netPaid
            from Booking b
            where b.event.id = :eventId
            group by b.status
            """)
    List<StatusTotals> totalsByStatus(Long eventId);

    interface StatusTotals {
        BookingStatus getStatus();

        Long getCount();

        BigDecimal getAgreed();

        BigDecimal getNetPaid();
    }
}
