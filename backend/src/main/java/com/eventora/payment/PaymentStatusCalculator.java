package com.eventora.payment;

import com.eventora.booking.BookingStatus;
import java.math.BigDecimal;

/**
 * Works out a booking's payment status from amounts. Plain Java arithmetic on BigDecimal: no AI and
 * no floating point is involved in money.
 *
 * <ol>
 *   <li>No agreed amount (or zero): NOT_REQUIRED.</li>
 *   <li>Cancelled or rejected with nothing paid: NOT_REQUIRED.</li>
 *   <li>Something refunded and refunds cover everything paid: REFUNDED.</li>
 *   <li>Otherwise on the net amount (paid minus refunded): nothing yet is PENDING, the agreed amount
 *       or more is FULLY_PAID, at least the advance is ADVANCE_PAID, anything else PARTIALLY_PAID.</li>
 * </ol>
 */
public final class PaymentStatusCalculator {

    private PaymentStatusCalculator() {
    }

    public static PaymentStatus calculate(BookingStatus status, BigDecimal agreed, BigDecimal advance,
                                          BigDecimal paid, BigDecimal refunded) {
        BigDecimal totalPaid = paid == null ? BigDecimal.ZERO : paid;
        BigDecimal totalRefunded = refunded == null ? BigDecimal.ZERO : refunded;
        if (agreed == null || agreed.signum() <= 0) {
            return PaymentStatus.NOT_REQUIRED;
        }
        if ((status == BookingStatus.CANCELLED || status == BookingStatus.REJECTED) && totalPaid.signum() == 0) {
            return PaymentStatus.NOT_REQUIRED;
        }
        if (totalRefunded.signum() > 0 && totalRefunded.compareTo(totalPaid) >= 0) {
            return PaymentStatus.REFUNDED;
        }
        BigDecimal net = totalPaid.subtract(totalRefunded);
        if (net.signum() <= 0) {
            return PaymentStatus.PENDING;
        }
        if (net.compareTo(agreed) >= 0) {
            return PaymentStatus.FULLY_PAID;
        }
        if (advance != null && advance.signum() > 0 && net.compareTo(advance) >= 0) {
            return PaymentStatus.ADVANCE_PAID;
        }
        return PaymentStatus.PARTIALLY_PAID;
    }
}
