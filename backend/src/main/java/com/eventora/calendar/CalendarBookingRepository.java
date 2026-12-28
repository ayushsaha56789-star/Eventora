package com.eventora.calendar;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingStatus;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.repository.Repository;

/** Read-only view of an event's bookings for its calendar file. */
public interface CalendarBookingRepository extends Repository<Booking, Long> {

    @EntityGraph(attributePaths = "vendorProfile")
    List<Booking> findByEventIdAndStatusInOrderByStartAtAscIdAsc(Long eventId, Collection<BookingStatus> statuses);
}
