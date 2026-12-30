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
        Range range = range(from, to, clock);
        VendorProfile vendor = vendors.findApproved(slug);
        List<DayDto> days = busyDays(vendor.getId(), range).stream()
                .map(d -> new DayDto(d.date(), d.blocked(), d.booked()))
                .toList();
        return new AvailabilityDto(vendor.getSlug(), range.from(), range.to(), days);
    }

    /** A checked date range, both ends included. */
    public record Range(LocalDate from, LocalDate to) {
    }

    /** {@code from} defaults to today in India and {@code to} to {@value #DEFAULT_DAYS} days later. */
    public static Range range(LocalDate from, LocalDate to, Clock clock) {
        LocalDate start = from != null ? from : IndiaTime.today(clock);
        LocalDate end = to != null ? to : start.plusDays(DEFAULT_DAYS);
        if (end.isBefore(start)) {
            throw ApiException.invalidFields(Map.of("to", "The end date must be on or after the start date."));
        }
        if (ChronoUnit.DAYS.between(start, end) > MAX_DAYS) {
            throw ApiException.invalidFields(Map.of("to", "Ask for at most " + MAX_DAYS + " days at a time."));
        }
        return new Range(start, end);
    }

    /** A busy day with the vendor's private note (null when the day is not blocked or has no note). */
    public record BusyDay(LocalDate date, boolean blocked, List<SlotDto> booked, String note) {
    }

    /**
     * The days in the range that are blocked or have a confirmed booking, in date order. The public
     * calendar drops the notes; the vendor's own calendar shows them.
     */
    public List<BusyDay> busyDays(Long vendorProfileId, Range range) {
        Map<LocalDate, VendorAvailability> blocked = new TreeMap<>();
        availability.findByVendorProfileIdAndDayBetweenOrderByDayAsc(vendorProfileId, range.from(), range.to())
                .forEach(a -> blocked.put(a.getDay(), a));
        Map<LocalDate, List<SlotDto>> booked = new TreeMap<>();
        Instant periodEnd = IndiaTime.startOfDay(range.to().plusDays(1));
        for (Booking b : bookings.findInPeriod(vendorProfileId, BookingStatus.CONFIRMED,
                IndiaTime.startOfDay(range.from()), periodEnd)) {
            LocalDate day = IndiaTime.dateOf(b.getStartAt());
            booked.computeIfAbsent(day, d -> new ArrayList<>()).add(slotOf(b, day));
        }

        TreeSet<LocalDate> busy = new TreeSet<>(blocked.keySet());
        busy.addAll(booked.keySet());
        return busy.stream()
                .filter(d -> !d.isBefore(range.from()) && !d.isAfter(range.to()))
                .map(d -> {
                    VendorAvailability block = blocked.get(d);
                    return new BusyDay(d, block != null, booked.getOrDefault(d, List.of()),
                            block == null ? null : block.getNote());
                })
                .toList();
    }

    /** One day's confirmed bookings, for the vendor's calendar after a change. */
    public List<SlotDto> bookedOn(Long vendorProfileId, LocalDate day) {
        return bookings.findInPeriod(vendorProfileId, BookingStatus.CONFIRMED, IndiaTime.startOfDay(day),
                        IndiaTime.startOfDay(day.plusDays(1))).stream()
                .filter(b -> IndiaTime.dateOf(b.getStartAt()).equals(day))
                .map(b -> slotOf(b, day))
                .toList();
    }

    private static SlotDto slotOf(Booking b, LocalDate day) {
        if (b.isAllDay()) {
            return new SlotDto(null, null, true);
        }
        boolean toMidnight = b.getEndAt().equals(IndiaTime.startOfDay(day.plusDays(1)));
        return new SlotDto(IndiaTime.timeOf(b.getStartAt()), toMidnight ? null : IndiaTime.timeOf(b.getEndAt()), false);
    }
}
