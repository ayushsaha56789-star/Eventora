package com.eventora.stats;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingStatus;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.payment.Payment;
import com.eventora.payment.PaymentRecordStatus;
import com.eventora.stats.VendorStatsRepository.StatusCount;
import com.eventora.vendor.StudioAccess;
import com.eventora.vendor.VendorProfile;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The vendor's earnings and numbers for one year (docs/PHASE5_API.md, section 5). Every figure is
 * worked out here in Java from the stored bookings and payments; the page only shows them. Months
 * and years are in India time. Eventora takes no money: payments are records of money the customer
 * paid the vendor directly.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class VendorStatsService {

    public static final int MIN_YEAR = 2000;
    public static final int MAX_YEAR = 2100;

    /** Bookings whose value counts: the customer and vendor agreed and the vendor confirmed. */
    static final Set<BookingStatus> BOOKED = EnumSet.of(BookingStatus.CONFIRMED, BookingStatus.COMPLETED);
    /** A request counts as answered once the vendor quoted, accepted or declined it. */
    static final Set<BookingStatus> ANSWERS =
            EnumSet.of(BookingStatus.QUOTATION_SENT, BookingStatus.ACCEPTED, BookingStatus.REJECTED);

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);

    private final StudioAccess studio;
    private final VendorStatsRepository stats;
    private final Clock clock;

    public VendorStatsDto forYear(Long userId, Integer requestedYear) {
        int year = requestedYear != null ? requestedYear : IndiaTime.today(clock).getYear();
        if (year < MIN_YEAR || year > MAX_YEAR) {
            throw ApiException.invalidFields(Map.of("year", "Choose a year from " + MIN_YEAR + " to " + MAX_YEAR + "."));
        }
        VendorProfile vendor = studio.vendor(userId);
        Long vendorId = vendor.getId();
        Instant from = IndiaTime.startOfDay(LocalDate.of(year, 1, 1));
        Instant to = IndiaTime.startOfDay(LocalDate.of(year + 1, 1, 1));
        boolean demo = false;

        // Booked value and what is still due, by the event's date.
        BigDecimal[] bookedByMonth = zeros();
        BigDecimal outstanding = ZERO;
        List<Booking> booked = stats.findByEventDate(vendorId, BOOKED, from, to);
        for (Booking b : booked) {
            int month = IndiaTime.dateOf(b.getStartAt()).getMonthValue() - 1;
            bookedByMonth[month] = bookedByMonth[month].add(orZero(b.getAgreedAmount()));
            outstanding = outstanding.add(orZero(b.balanceDue()));
            demo |= b.isDemo();
        }

        // Money received, by the day each payment was confirmed. Refunds count against it.
        BigDecimal[] receivedByMonth = zeros();
        BigDecimal refunded = ZERO;
        for (Payment p : stats.findConfirmedPayments(vendorId, PaymentRecordStatus.CONFIRMED, from, to)) {
            int month = IndiaTime.dateOf(p.getConfirmedAt()).getMonthValue() - 1;
            BigDecimal signed = p.isRefund() ? p.getAmount().negate() : p.getAmount();
            receivedByMonth[month] = receivedByMonth[month].add(signed);
            if (p.isRefund()) {
                refunded = refunded.add(p.getAmount());
            }
            demo |= p.isDemo();
        }

        List<VendorStatsDto.Month> months = new ArrayList<>(12);
        BigDecimal bookedValue = ZERO;
        BigDecimal received = ZERO;
        for (int m = 0; m < 12; m++) {
            months.add(new VendorStatsDto.Month(YearMonth.of(year, m + 1).toString(), bookedByMonth[m],
                    receivedByMonth[m]));
            bookedValue = bookedValue.add(bookedByMonth[m]);
            received = received.add(receivedByMonth[m]);
        }

        // The pipeline: requests sent in the year, by where they are now.
        Map<BookingStatus, Long> byStatus = new EnumMap<>(BookingStatus.class);
        for (StatusCount row : stats.countCreated(vendorId, from, to)) {
            byStatus.put(row.getStatus(), row.getCount());
            demo |= row.getDemoCount() != null && row.getDemoCount() > 0;
        }
        VendorStatsDto.Pipeline pipeline = new VendorStatsDto.Pipeline(
                count(byStatus, BookingStatus.REQUESTED), count(byStatus, BookingStatus.QUOTATION_SENT),
                count(byStatus, BookingStatus.ACCEPTED), count(byStatus, BookingStatus.CONFIRMED),
                count(byStatus, BookingStatus.COMPLETED), count(byStatus, BookingStatus.CANCELLED),
                count(byStatus, BookingStatus.REJECTED));

        // Every confirmed booking was accepted first, so the share can't go above 1.
        long answered = stats.countAnswered(vendorId, from, to, ANSWERS);
        long won = pipeline.confirmed() + pipeline.completed();
        BigDecimal conversionRate = answered == 0 ? null
                : BigDecimal.valueOf(won).divide(BigDecimal.valueOf(answered), 4, RoundingMode.HALF_UP);
        BigDecimal averageBookingValue = booked.isEmpty() ? null
                : bookedValue.divide(BigDecimal.valueOf(booked.size()), 2, RoundingMode.HALF_UP);

        return new VendorStatsDto(year, new VendorStatsDto.Totals(bookedValue, received, outstanding, refunded),
                months, pipeline, conversionRate, averageBookingValue,
                new VendorStatsDto.Rating(vendor.getRatingAvg(), vendor.getReviewCount()), demo);
    }

    private static BigDecimal[] zeros() {
        BigDecimal[] values = new BigDecimal[12];
        Arrays.fill(values, ZERO);
        return values;
    }

    private static BigDecimal orZero(BigDecimal value) {
        return value == null ? ZERO : value;
    }

    private static long count(Map<BookingStatus, Long> byStatus, BookingStatus status) {
        return byStatus.getOrDefault(status, 0L);
    }
}
