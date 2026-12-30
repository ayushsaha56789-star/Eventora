package com.eventora.payment;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    @EntityGraph(attributePaths = {"recordedBy", "refundOf"})
    List<Payment> findByBookingIdOrderByIdAsc(Long bookingId);

    /** The booking's payments that count towards its limit: not refunds, and not rejected (FAILED). */
    @Query("""
            select count(p) from Payment p
            where p.booking.id = :bookingId
              and p.kind <> com.eventora.payment.PaymentKind.REFUND
              and p.status <> com.eventora.payment.PaymentRecordStatus.FAILED
            """)
    long countCountedPayments(Long bookingId);

    long countByBookingIdAndStatus(Long bookingId, PaymentRecordStatus status);

    /** Refunds recorded against this payment. */
    long countByRefundOfId(Long paymentId);

    @Query("select p.booking.id from Payment p where p.id = :id")
    Optional<Long> bookingIdOf(Long id);
}
