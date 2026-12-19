package com.eventora.quotation;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface QuotationRepository extends JpaRepository<Quotation, Long> {

    @Query("select q from Quotation q left join fetch q.lineItems where q.booking.id = :bookingId order by q.versionNo desc")
    List<Quotation> findAllOfBooking(Long bookingId);

    List<Quotation> findByBookingIdAndStatus(Long bookingId, QuotationStatus status);

    List<Quotation> findByBookingIdInAndStatus(Collection<Long> bookingIds, QuotationStatus status);

    @Query("select coalesce(max(q.versionNo), 0) from Quotation q where q.booking.id = :bookingId")
    int maxVersion(Long bookingId);

    long countByBookingId(Long bookingId);

    @Query("select q.booking.id from Quotation q where q.id = :id")
    Optional<Long> bookingIdOf(Long id);
}
