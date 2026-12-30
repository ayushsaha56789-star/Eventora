package com.eventora.stats;

import java.math.BigDecimal;
import java.util.List;

/**
 * One year of a vendor's numbers. Money is in rupees. {@code conversionRate} is 0 to 1, or null
 * before any request was answered; {@code averageBookingValue} is null with no booked value.
 * {@code demo} is true when any booking or payment counted is DEMO DATA.
 */
public record VendorStatsDto(int year, Totals totals, List<Month> months, Pipeline pipeline,
                             BigDecimal conversionRate, BigDecimal averageBookingValue, Rating rating,
                             boolean demo) {

    /**
     * {@code bookedValue}: agreed amounts of confirmed and completed bookings dated in the year.
     * {@code received}: confirmed payments minus refunds, by the day they were confirmed.
     * {@code outstanding}: what is still due on those bookings. {@code refunded}: refunds in the year.
     */
    public record Totals(BigDecimal bookedValue, BigDecimal received, BigDecimal outstanding, BigDecimal refunded) {
    }

    /** {@code month} is {@code YYYY-MM}. */
    public record Month(String month, BigDecimal bookedValue, BigDecimal received) {
    }

    /** Requests sent in the year, by their status now. */
    public record Pipeline(long requested, long quoted, long accepted, long confirmed, long completed,
                           long cancelled, long rejected) {
    }

    /** From reviews that are not hidden; {@code average} is null with none. */
    public record Rating(BigDecimal average, int count) {
    }
}
