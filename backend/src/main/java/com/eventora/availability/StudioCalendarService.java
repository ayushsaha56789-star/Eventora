package com.eventora.availability;

import com.eventora.availability.AvailabilityService.BusyDay;
import com.eventora.availability.AvailabilityService.Range;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.common.validation.PlainText;
import com.eventora.vendor.StudioAccess;
import com.eventora.vendor.VendorProfile;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The vendor's own calendar (docs/PHASE5_API.md, section 4): the public busy days plus private
 * notes, and blocking or unblocking whole days. Days are keyed by date, so both can be repeated.
 */
@Service
@RequiredArgsConstructor
public class StudioCalendarService {

    public static final int NOTE_MAX = 200;

    public record CalendarDto(LocalDate from, LocalDate to, List<BusyDay> days) {
    }

    public record BlockRequest(@Size(max = NOTE_MAX, message = "Use at most 200 characters.") @PlainText String note) {
    }

    private final StudioAccess studio;
    private final AvailabilityService availabilityService;
    private final VendorAvailabilityRepository availability;
    private final Clock clock;

    @Transactional(readOnly = true)
    public CalendarDto calendar(Long userId, LocalDate from, LocalDate to) {
        Range range = AvailabilityService.range(from, to, clock);
        Long vendorId = studio.vendorId(userId);
        return new CalendarDto(range.from(), range.to(), availabilityService.busyDays(vendorId, range));
    }

    /**
     * Blocks the day, or changes its note if it is already blocked. Bookings already confirmed for
     * the day stay; new requests and confirmations are refused. Takes the vendor lock that confirming
     * a booking takes, so a block and a confirmation never cross.
     */
    @Transactional
    public BusyDay block(Long userId, LocalDate day, String note) {
        if (day.isBefore(IndiaTime.today(clock))) {
            throw ApiException.invalidFields(Map.of("date", "Past days can't be blocked."));
        }
        VendorProfile vendor = studio.lockedVendor(userId);
        String text = note == null || note.isBlank() ? null : note.trim();
        VendorAvailability block = availability.findByVendorProfileIdAndDay(vendor.getId(), day)
                .orElseGet(() -> new VendorAvailability(vendor.getId(), day, null));
        block.setNote(text);
        availability.saveAndFlush(block);
        return new BusyDay(day, true, availabilityService.bookedOn(vendor.getId(), day), text);
    }

    /** Unblocks the day. Unblocking a day that isn't blocked does nothing. */
    @Transactional
    public void unblock(Long userId, LocalDate day) {
        VendorProfile vendor = studio.lockedVendor(userId);
        availability.findByVendorProfileIdAndDay(vendor.getId(), day).ifPresent(availability::delete);
    }
}
