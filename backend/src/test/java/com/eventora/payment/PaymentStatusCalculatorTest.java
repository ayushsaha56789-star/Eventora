package com.eventora.payment;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.booking.BookingStatus;
import java.math.BigDecimal;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PaymentStatusCalculatorTest {

    private static BigDecimal money(String value) {
        return value == null || value.isBlank() ? null : new BigDecimal(value);
    }

    @ParameterizedTest(name = "{0} agreed={1} advance={2} paid={3} refunded={4} -> {5}")
    @CsvSource(nullValues = "-", value = {
            // Nothing to pay
            "REQUESTED,       -,     -,    0,     0,     NOT_REQUIRED",
            "ACCEPTED,        0,     -,    0,     0,     NOT_REQUIRED",
            "CANCELLED,       10000, 2000, 0,     0,     NOT_REQUIRED",
            "REJECTED,        10000, -,    0,     0,     NOT_REQUIRED",
            // Waiting for money
            "ACCEPTED,        10000, 2000, 0,     0,     PENDING",
            "CONFIRMED,       10000, -,    -,     -,     PENDING",
            // Part paid
            "ACCEPTED,        10000, 2000, 1000,  0,     PARTIALLY_PAID",
            "CONFIRMED,       10000, -,    1000,  0,     PARTIALLY_PAID",
            "CONFIRMED,       10000, 2000, 2000,  0,     ADVANCE_PAID",
            "CONFIRMED,       10000, 2000, 9999.99, 0,   ADVANCE_PAID",
            "COMPLETED,       10000, 2000, 10000, 0,     FULLY_PAID",
            "COMPLETED,       10000, -,    10000, 0,     FULLY_PAID",
            // Refunds are taken off what was paid
            "CONFIRMED,       10000, 2000, 10000, 500,   ADVANCE_PAID",
            "CONFIRMED,       10000, 2000, 3000,  1500,  PARTIALLY_PAID",
            "CANCELLED,       10000, 2000, 2000,  0,     ADVANCE_PAID",
            "CANCELLED,       10000, 2000, 2000,  2000,  REFUNDED",
            "CANCELLED,       10000, 2000, 2000,  500,   PARTIALLY_PAID",
    })
    void worksOutTheStatusFromTheTotals(BookingStatus status, String agreed, String advance, String paid,
                                        String refunded, PaymentStatus expected) {
        assertThat(PaymentStatusCalculator.calculate(status, money(agreed), money(advance), money(paid), money(refunded)))
                .isEqualTo(expected);
    }
}
