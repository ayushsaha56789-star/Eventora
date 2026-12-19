package com.eventora.availability;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingRepository;
import com.eventora.booking.BookingStatus;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A vendor's public calendar: days they have blocked and the times of their confirmed bookings.
 * Nothing about who booked, or the vendor's own notes, is shown.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AvailabilityService {

    public static final int DEFAULT_DAYS = 60;
    public static final int MAX_DAYS = 92;

    /** A confirmed booking's time on that day, in India time. {@code endTime} is null when it runs to midnight. */
    public record SlotDto(LocalTime startTime, LocalTime endTime, boolean allDay) {
    }

    public record DayDto(LocalDate date, boolean blocked, List<SlotDto> booked) {
    }

    /** Only days with a block or a confirmed booking are listed; every other day in the range is free. */
    public record AvailabilityDto(String vendorSlug, LocalDate from, LocalDate to, List<DayDto> days) {
    }

    private final VendorService vendors;
    private final VendorAvailabilityRepository availability;
    private final BookingRepository bookings;
    private final Clock clock;

    public AvailabilityDto forVendor(String slug, LocalDate from, LocalDate to) {
        LocalDate start = from != null ? from : IndiaTime.today(clock);
        LocalDate end = to != null ? to : start.plusDays(DEFAULT_DAYS);
        if (end.isBefore(start)) {
            throw ApiException.invalidFields(Map.of("to", "The end date must be on or after the start date."));
        }
        if (ChronoUnit.DAYS.between(start, end) > MAX_DAYS) {
            throw ApiException.invalidFields(Map.of("to", "Ask for at most " + MAX_DAYS + " days at a time."));
        }
        VendorProfile vendor = vendors.findApproved(slug);

        Set<LocalDate> blocked = new TreeSet<>();
        availability.findByVendorProfileIdAndDayBetweenOrderByDayAsc(vendor.getId(), start, end)
                .forEach(a -> blocked.add(a.getDay()));
        Map<LocalDate, List<SlotDto>> booked = new TreeMap<>();
        Instant periodEnd = IndiaTime.startOfDay(end.plusDays(1));
        for (Booking b : bookings.findInPeriod(vendor.getId(), BookingStatus.CONFIRMED, IndiaTime.startOfDay(start),
                periodEnd)) {
            LocalDate day = IndiaTime.dateOf(b.getStartAt());
            boolean toMidnight = b.getEndAt().equals(IndiaTime.startOfDay(day.plusDays(1)));
            SlotDto slot = b.isAllDay() ? new SlotDto(null, null, true)
                    : new SlotDto(IndiaTime.timeOf(b.getStartAt()), toMidnight ? null : IndiaTime.timeOf(b.getEndAt()),
                    false);
            booked.computeIfAbsent(day, d -> new ArrayList<>()).add(slot);
        }

        TreeSet<LocalDate> busy = new TreeSet<>(blocked);
        busy.addAll(booked.keySet());
        List<DayDto> days = busy.stream()
                .filter(d -> !d.isBefore(start) && !d.isAfter(end))
                .map(d -> new DayDto(d, blocked.contains(d), booked.getOrDefault(d, List.of())))
                .toList();
        return new AvailabilityDto(vendor.getSlug(), start, end, days);
    }
}
