package com.eventora.budget;

import com.eventora.booking.Booking;
import java.util.List;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Read-only view of an event's bookings for the budget, with the service type of each loaded. */
public interface BudgetBookingRepository extends Repository<Booking, Long> {

    @Query("""
            select b from Booking b
              join fetch b.vendorProfile v
              join fetch v.primaryCategory
              left join fetch b.servicePackage p
              left join fetch p.service s
              left join fetch s.vendorCategory
            where b.event.id = :eventId
            order by b.createdAt asc, b.id asc
            """)
    List<Booking> findForBudget(Long eventId);
}
