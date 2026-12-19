package com.eventora.payment;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    @EntityGraph(attributePaths = {"recordedBy", "refundOf"})
    List<Payment> findByBookingIdOrderByIdAsc(Long bookingId);

    long countByBookingId(Long bookingId);

    @Query("select p.booking.id from Payment p where p.id = :id")
    Optional<Long> bookingIdOf(Long id);
}
