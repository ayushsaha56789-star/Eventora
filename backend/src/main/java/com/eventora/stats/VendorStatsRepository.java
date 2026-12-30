package com.eventora.stats;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingStatus;
import com.eventora.payment.Payment;
import com.eventora.payment.PaymentRecordStatus;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Read-only queries behind the vendor's earnings page. Periods are [from, to). */
public interface VendorStatsRepository extends Repository<Booking, Long> {

    /** The vendor's bookings in the given statuses whose event starts in the period. */
    @Query("""
            select b from Booking b
            where b.vendorProfile.id = :vendorProfileId and b.status in :statuses
              and b.startAt >= :from and b.startAt < :to
            """)
    List<Booking> findByEventDate(Long vendorProfileId, Collection<BookingStatus> statuses, Instant from, Instant to);

    /** Payments (and refunds) on the vendor's bookings that were confirmed in the period. */
    @Query("""
            select p from Payment p
            where p.booking.vendorProfile.id = :vendorProfileId and p.status = :status
              and p.confirmedAt >= :from and p.confirmedAt < :to
            """)
    List<Payment> findConfirmedPayments(Long vendorProfileId, PaymentRecordStatus status, Instant from, Instant to);

    /** Requests sent to the vendor in the period, by their status now. */
    @Query("""
            select b.status as status, count(b) as count,
                   sum(case when b.demo = true then 1 else 0 end) as demoCount
            from Booking b
            where b.vendorProfile.id = :vendorProfileId and b.createdAt >= :from and b.createdAt < :to
            group by b.status
            """)
    List<StatusCount> countCreated(Long vendorProfileId, Instant from, Instant to);

    /** Of the requests sent in the period, how many the vendor answered (quoted, accepted or declined). */
    @Query("""
            select count(distinct h.booking.id) from BookingStatusHistory h
            where h.booking.vendorProfile.id = :vendorProfileId
              and h.booking.createdAt >= :from and h.booking.createdAt < :to
              and h.toStatus in :answers
            """)
    long countAnswered(Long vendorProfileId, Instant from, Instant to, Collection<BookingStatus> answers);

    interface StatusCount {
        BookingStatus getStatus();

        Long getCount();

        Long getDemoCount();
    }
}
