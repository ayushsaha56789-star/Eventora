package com.eventora.booking;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.validation.PlainText;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The limits on payment records and messages in one booking (B7 security review): neither side can
 * use up the other's room, and records that were rejected never block a payment or a refund. The
 * rows that fill a booking up are written straight to the database.
 */
class BookingLimitsIntegrationTest extends BookingTestSupport {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void theCustomerCanHaveOnlySoManyPaymentsWaitingForTheVendor() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        long id = confirmedBooking(customer, saffron);
        insertPayments(id, PaymentService.MAX_WAITING_PAYMENTS - 1, "INSTALMENT", "RECORDED", null);

        long last = pay(customer, id, "1", "INSTALMENT");
        payOne(customer, id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PAYMENTS_WAITING"));
        // The vendor's own records are confirmed at once, so they still go in.
        pay(saffron, id, "1", "INSTALMENT");
        // Once the vendor rejects one, the customer can record another.
        postEmpty("/api/payments/" + last + "/reject", saffron).andExpect(status().isOk());
        pay(customer, id, "1", "INSTALMENT");
    }

    @Test
    void rejectedPaymentsAndRefundsDoNotCountTowardsTheBookingsLimit() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        long id = confirmedBooking(customer, saffron);
        long advance = pay(saffron, id, "1000", "ADVANCE");
        insertPayments(id, 30, "INSTALMENT", "FAILED", null);
        insertPayments(id, 10, "REFUND", "CONFIRMED", advance);
        insertPayments(id, PaymentService.MAX_PAYMENTS_PER_BOOKING - 2, "INSTALMENT", "CONFIRMED", null);

        // 99 counted so far (the advance and 98 more): one more fits.
        pay(saffron, id, "1", "INSTALMENT");
        payOne(saffron, id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PAYMENT_LIMIT"));
        payOne(customer, id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PAYMENT_LIMIT"));
        // A full booking can still refund.
        refundOne(saffron, advance).andExpect(status().isCreated());
    }

    @Test
    void aPaymentCanBeRefundedInOnlySoManyParts() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        long id = confirmedBooking(customer, saffron);
        long advance = pay(saffron, id, "1000", "ADVANCE");
        insertPayments(id, PaymentService.MAX_REFUNDS_PER_PAYMENT - 1, "REFUND", "CONFIRMED", advance);

        refundOne(saffron, advance).andExpect(status().isCreated());
        refundOne(saffron, advance)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("REFUND_LIMIT"));
        // Another payment of the same booking has its own parts.
        long other = pay(saffron, id, "500", "INSTALMENT");
        refundOne(saffron, other).andExpect(status().isCreated());
    }

    @Test
    void eachSideHasItsOwnRoomForMessages() throws Exception {
        String customer = customer();
        String marigold = vendor(MARIGOLD_LOGIN);
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD, null, null, null);
        long customerId = jdbc.queryForObject("select customer_id from bookings where id = ?", Long.class, id);
        jdbc.update("""
                insert into messages (booking_id, sender_id, body, read_at)
                select ?, ?, 'Earlier message ' || n, now() from generate_series(1, ?) n""",
                id, customerId, MessageService.MAX_MESSAGES_PER_SIDE - 1);

        message(customer, id, "One more question.").andExpect(status().isCreated());
        message(customer, id, "And another.")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MESSAGES_SENT_LIMIT"));
        // The vendor can still answer.
        message(marigold, id, "Happy to help.").andExpect(status().isCreated());
    }

    @Test
    void textThatHidesOrReordersCharactersIsRefused() throws Exception {
        String customer = customer();
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD, null, null, null);

        // U+202E (right-to-left override) would show "Pay to 4321 cca" for "Pay to acc 1234".
        postJson("/api/bookings/" + id + "/messages", customer, """
                {"body":"Pay to \\u202Eacc 1234"}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.body").value(PlainText.MESSAGE));
        postJson("/api/bookings/" + id + "/cancel", customer, """
                {"reason":"Changed\\u0007 plans"}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").value(PlainText.MESSAGE));
        // Hindi, emoji and line breaks are all fine.
        message(customer, id, "क्या आप आ सकते हैं? 🎉\\nधन्यवाद").andExpect(status().isCreated());
    }

    @Test
    void aComplaintsSubjectIsOneLineOfPlainText() throws Exception {
        String customer = customer();
        postJson("/api/complaints", customer, """
                {"subject":"Late\\u200B arrival","description":"The decorator arrived two hours late."}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.subject").value(PlainText.MESSAGE));
        postJson("/api/complaints", customer, """
                {"subject":"Late arrival","description":"The decorator arrived \\u2066two hours\\u2069 late."}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.description").value(PlainText.MESSAGE));
    }

    private long confirmedBooking(String customer, String saffron) throws Exception {
        long event = createEvent(customer, nextDate(), 100);
        long id = request(customer, event, SAFFRON, packageId(SAFFRON, "Snacks & High Tea"), null, null);
        postEmpty("/api/bookings/" + id + "/accept", saffron).andExpect(status().isOk());
        postEmpty("/api/bookings/" + id + "/confirm", saffron).andExpect(status().isOk());
        return id;
    }

    /** Adds {@code count} payments of 1 rupee to the booking. {@code refundOf} is for refunds only. */
    private void insertPayments(long bookingId, int count, String kind, String status, Long refundOf) {
        jdbc.update("""
                insert into payments (booking_id, amount, kind, method, status, paid_at, refund_of_id, confirmed_at)
                select cast(? as bigint), 1, cast(? as varchar), 'CASH', cast(? as varchar), now(),
                       cast(? as bigint), case when cast(? as varchar) = 'CONFIRMED' then now() end
                from generate_series(1, cast(? as int))""",
                bookingId, kind, status, refundOf, status, count);
    }

    private ResultActions payOne(String auth, long bookingId) throws Exception {
        return postJson("/api/bookings/" + bookingId + "/payments", auth, """
                {"amount":1,"kind":"INSTALMENT","method":"CASH"}""");
    }

    private ResultActions refundOne(String vendorAuth, long paymentId) throws Exception {
        return postJson("/api/payments/" + paymentId + "/refund", vendorAuth, """
                {"amount":1,"method":"UPI"}""");
    }

    private ResultActions message(String auth, long bookingId, String body) throws Exception {
        return postJson("/api/bookings/" + bookingId + "/messages", auth, "{\"body\":\"" + body + "\"}");
    }
}
