package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.RecordPaymentRequest;
import com.eventora.booking.BookingDtos.RefundRequest;
import com.eventora.booking.BookingSupport.Actor;
import com.eventora.common.exception.ApiException;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationType;
import com.eventora.payment.Payment;
import com.eventora.payment.PaymentKind;
import com.eventora.payment.PaymentRecordStatus;
import com.eventora.payment.PaymentRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Simulated payments: a ledger of what was paid outside the app (cash, UPI, bank transfer, card) or a
 * SIMULATED payment for testing. No money moves and no payment gateway is used.
 *
 * <p>A payment the customer records waits (RECORDED) until the vendor confirms it; a payment the
 * vendor records is CONFIRMED at once. Only confirmed payments count towards the booking's totals, and
 * the payment status is worked out in Java by {@link com.eventora.payment.PaymentStatusCalculator}.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class PaymentService {

    /** Payments waiting or confirmed; rejected ones and refunds don't count. */
    public static final int MAX_PAYMENTS_PER_BOOKING = 100;
    /** Payments the customer recorded that wait for the vendor at one time. */
    public static final int MAX_WAITING_PAYMENTS = 20;
    /** Refunds of one payment (partial refunds add up to at most its amount). */
    public static final int MAX_REFUNDS_PER_PAYMENT = 20;

    private final BookingSupport support;
    private final PaymentRepository payments;
    private final Clock clock;

    public BookingDetailDto record(AuthUser auth, Long bookingId, RecordPaymentRequest request) {
        Actor actor = support.actor(auth);
        Booking b = support.loadForUpdate(actor, bookingId);
        if (!BookingStatus.PAYABLE.contains(b.getStatus())) {
            throw ApiException.conflict("PAYMENTS_NOT_OPEN", "Payments can be recorded once the booking is accepted.");
        }
        if (b.getAgreedAmount() == null || b.getAgreedAmount().signum() <= 0) {
            throw ApiException.conflict("PAYMENT_NOT_REQUIRED", "This booking has no amount to pay.");
        }
        if (request.kind() == PaymentKind.REFUND) {
            throw ApiException.invalidFields(Map.of("kind", "Refunds are recorded by the vendor, from a payment."));
        }
        boolean byVendor = actor.party() == Party.VENDOR;
        requireRoom(b, byVendor);
        BigDecimal amount = request.amount().setScale(2);
        requireWithinAgreed(b, amount, null);

        Payment p = new Payment(b, amount, request.kind(), request.method(),
                byVendor ? PaymentRecordStatus.CONFIRMED : PaymentRecordStatus.RECORDED, clock.instant(), actor.user());
        p.setReference(blankToNull(request.reference()));
        p.setNote(blankToNull(request.note()));
        payments.save(p);
        support.refreshPayments(b);

        if (byVendor) {
            support.notifyCustomer(b, NotificationType.PAYMENT_CONFIRMED, NotificationMessage.of("payment.recordedByVendor")
                    .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                    .money("amount", amount).method("method", request.method()));
        } else {
            support.notifyVendor(b, NotificationType.PAYMENT_RECORDED, NotificationMessage.of("payment.recordedByCustomer")
                    .text("ref", b.getBookingRef()).text("customer", b.getCustomer().getFullName())
                    .money("amount", amount).method("method", request.method()));
        }
        return support.detail(b, actor);
    }

    /** The vendor confirms a payment the customer recorded. */
    public BookingDetailDto confirm(AuthUser auth, Long paymentId) {
        Actor actor = support.vendor(auth);
        Booking b = lockBookingOf(actor, paymentId);
        Payment p = pending(paymentId);
        requireWithinAgreed(b, p.getAmount(), p.getId());
        p.confirm(clock.instant());
        support.refreshPayments(b);
        support.notifyCustomer(b, NotificationType.PAYMENT_CONFIRMED, NotificationMessage.of("payment.confirmed")
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                .money("amount", p.getAmount()));
        return support.detail(b, actor);
    }

    /** The vendor says a payment the customer recorded was not received. */
    public BookingDetailDto reject(AuthUser auth, Long paymentId, String note) {
        Actor actor = support.vendor(auth);
        Booking b = lockBookingOf(actor, paymentId);
        Payment p = pending(paymentId);
        p.setStatus(PaymentRecordStatus.FAILED);
        support.refreshPayments(b);
        String why = blankToNull(note);
        support.notifyCustomer(b, NotificationType.PAYMENT_REJECTED,
                NotificationMessage.of(why == null ? "payment.notReceived" : "payment.notReceivedWithReason")
                        .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                        .money("amount", p.getAmount()).text("reason", why));
        return support.detail(b, actor);
    }

    /** The vendor records a refund of (part of) a confirmed payment. */
    public BookingDetailDto refund(AuthUser auth, Long paymentId, RefundRequest request) {
        Actor actor = support.vendor(auth);
        Booking b = lockBookingOf(actor, paymentId);
        Payment original = payments.findById(paymentId).orElseThrow(() -> ApiException.notFound("Payment"));
        if (original.isRefund() || !original.isConfirmed()) {
            throw ApiException.conflict("NOT_REFUNDABLE", "Only confirmed payments can be refunded.");
        }
        BigDecimal refundedSoFar = payments.findByBookingIdOrderByIdAsc(b.getId()).stream()
                .filter(r -> r.isRefund() && r.isConfirmed() && r.getRefundOf().getId().equals(original.getId()))
                .map(Payment::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal remaining = original.getAmount().subtract(refundedSoFar);
        BigDecimal amount = request.amount().setScale(2);
        if (amount.compareTo(remaining) > 0) {
            throw ApiException.conflict("REFUND_TOO_LARGE", remaining.signum() == 0
                    ? "This payment has already been refunded in full."
                    : "At most " + BookingSupport.rupees(remaining) + " of this payment can still be refunded.");
        }
        // Its own limit, not the booking's: payments that wait or were rejected never block a refund.
        if (payments.countByRefundOfId(original.getId()) >= MAX_REFUNDS_PER_PAYMENT) {
            throw ApiException.conflict("REFUND_LIMIT",
                    "A payment can be refunded in up to " + MAX_REFUNDS_PER_PAYMENT + " parts.");
        }
        Payment refund = new Payment(b, amount, PaymentKind.REFUND, request.method(), PaymentRecordStatus.CONFIRMED,
                clock.instant(), actor.user());
        refund.setRefundOf(original);
        refund.setReference(blankToNull(request.reference()));
        refund.setNote(blankToNull(request.note()));
        payments.save(refund);
        support.refreshPayments(b);
        support.notifyCustomer(b, NotificationType.PAYMENT_REFUNDED, NotificationMessage.of("payment.refunded")
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                .money("amount", amount));
        return support.detail(b, actor);
    }

    private Booking lockBookingOf(Actor actor, Long paymentId) {
        Long bookingId = payments.bookingIdOf(paymentId).orElseThrow(() -> ApiException.notFound("Payment"));
        return support.loadForUpdate(actor, bookingId, "Payment");
    }

    private Payment pending(Long paymentId) {
        Payment p = payments.findById(paymentId).orElseThrow(() -> ApiException.notFound("Payment"));
        if (p.getStatus() != PaymentRecordStatus.RECORDED) {
            throw ApiException.conflict("PAYMENT_NOT_PENDING", "Only payments waiting for confirmation can be "
                    + "confirmed or rejected.");
        }
        return p;
    }

    /**
     * Rejected payments don't count, so a vendor rejecting a customer's records frees the room again.
     * The customer can have only {@value #MAX_WAITING_PAYMENTS} waiting at once, so they can never
     * fill the booking's room before the vendor has looked at them.
     */
    private void requireRoom(Booking b, boolean byVendor) {
        if (payments.countCountedPayments(b.getId()) >= MAX_PAYMENTS_PER_BOOKING) {
            throw ApiException.conflict("PAYMENT_LIMIT",
                    "A booking can have up to " + MAX_PAYMENTS_PER_BOOKING + " payment records.");
        }
        if (!byVendor && payments.countByBookingIdAndStatus(b.getId(), PaymentRecordStatus.RECORDED)
                >= MAX_WAITING_PAYMENTS) {
            throw ApiException.conflict("PAYMENTS_WAITING", "Up to " + MAX_WAITING_PAYMENTS
                    + " payments can wait for the vendor to confirm them. Wait until the vendor confirms or rejects one.");
        }
    }

    /**
     * Refuses a payment that would take confirmed plus waiting payments (less refunds) above the
     * agreed amount. {@code excludeId} is the payment being confirmed, so it is not counted twice.
     */
    private void requireWithinAgreed(Booking b, BigDecimal amount, Long excludeId) {
        BigDecimal committed = BigDecimal.ZERO;
        for (Payment p : payments.findByBookingIdOrderByIdAsc(b.getId())) {
            if (p.getId().equals(excludeId)) {
                continue;
            }
            if (p.isRefund()) {
                if (p.isConfirmed()) {
                    committed = committed.subtract(p.getAmount());
                }
            } else if (p.getStatus() == PaymentRecordStatus.CONFIRMED || p.getStatus() == PaymentRecordStatus.RECORDED) {
                committed = committed.add(p.getAmount());
            }
        }
        if (committed.add(amount).compareTo(b.getAgreedAmount()) > 0) {
            BigDecimal room = b.getAgreedAmount().subtract(committed).max(BigDecimal.ZERO);
            throw ApiException.conflict("OVERPAYMENT", "This would take the total above the agreed "
                    + BookingSupport.rupees(b.getAgreedAmount()) + ". The most that can be recorded now is "
                    + BookingSupport.rupees(room) + ".");
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
