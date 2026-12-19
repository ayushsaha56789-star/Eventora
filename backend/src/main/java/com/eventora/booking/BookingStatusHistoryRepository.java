package com.eventora.booking;

import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BookingStatusHistoryRepository extends JpaRepository<BookingStatusHistory, Long> {

    @EntityGraph(attributePaths = "changedBy")
    List<BookingStatusHistory> findByBookingIdOrderByIdAsc(Long bookingId);
}
