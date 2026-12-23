package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.LineItemRequest;
import com.eventora.booking.BookingDtos.QuotationRequest;
import com.eventora.booking.BookingSupport.Actor;
import com.eventora.common.exception.ApiException;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationType;
import com.eventora.quotation.Quotation;
import com.eventora.quotation.QuotationRepository;
import com.eventora.quotation.QuotationStatus;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Quotations: the vendor sends one (a new one replaces the one waiting), the customer accepts or
 * declines it. Accepting fixes the agreed amount and advance; amounts are entered by the vendor and
 * checked here, never worked out by AI.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class QuotationService {

    public static final int MAX_QUOTATIONS_PER_BOOKING = 20;
    public static final int MAX_VALID_DAYS = 365;

    private final BookingSupport support;
    private final QuotationRepository quotations;

    public BookingDetailDto send(AuthUser auth, Long bookingId, QuotationRequest request) {
        Actor actor = support.vendor(auth);
        Booking b = support.loadForUpdate(actor, bookingId);
        support.requireApproved(actor);
        BookingStateMachine.check(b.getStatus(), BookingStatus.QUOTATION_SENT);

        BigDecimal amount = request.amount().setScale(2);
        BigDecimal advance = request.advanceAmount() == null ? BigDecimal.ZERO.setScale(2)
                : request.advanceAmount().setScale(2);
        List<LineItemRequest> items = request.lineItems() == null ? List.of() : request.lineItems();
        LocalDate today = support.today();
        Map<String, String> errors = new LinkedHashMap<>();
        if (amount.signum() <= 0) {
            errors.put("amount", "Enter an amount above zero.");
        } else if (!items.isEmpty()) {
            BigDecimal sum = items.stream().map(LineItemRequest::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
            if (sum.compareTo(amount) != 0) {
                errors.put("amount", "The line items add up to " + BookingSupport.rupees(sum)
                        + ", which is not the total of " + BookingSupport.rupees(amount) + ".");
            }
        }
        if (advance.compareTo(amount) > 0) {
            errors.put("advanceAmount", "The advance cannot be more than the total.");
        }
        if (request.validUntil().isBefore(today) || request.validUntil().isAfter(today.plusDays(MAX_VALID_DAYS))) {
            errors.put("validUntil", "Choose a date from today up to one year ahead.");
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        if (quotations.countByBookingId(b.getId()) >= MAX_QUOTATIONS_PER_BOOKING) {
            throw ApiException.conflict("QUOTATION_LIMIT",
                    "A booking can have up to " + MAX_QUOTATIONS_PER_BOOKING + " quotations.");
        }
        support.requireNoConflict(b);

        boolean revised = b.getStatus() == BookingStatus.QUOTATION_SENT;
        quotations.findByBookingIdAndStatus(b.getId(), QuotationStatus.SENT)
                .forEach(q -> q.setStatus(QuotationStatus.SUPERSEDED));
        quotations.flush();
        int version = quotations.maxVersion(b.getId()) + 1;
        Quotation q = new Quotation(b, version, amount, advance, request.validUntil(), actor.user());
        q.setTerms(request.terms() == null || request.terms().isBlank() ? null : request.terms().trim());
        items.forEach(item -> q.addLineItem(item.label().trim(), item.amount().setScale(2)));
        quotations.save(q);
        support.move(b, BookingStatus.QUOTATION_SENT, actor.user(), null, HistoryNote.QUOTATION_SENT, version);

        String key = (revised ? "quotation.revised" : "quotation.sent") + (advance.signum() > 0 ? "WithAdvance" : "");
        support.notifyCustomer(b, NotificationType.QUOTATION_SENT, NotificationMessage.of(key)
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                .money("amount", amount).money("advance", advance).date("day", request.validUntil()));
        return support.detail(b, actor);
    }

    public BookingDetailDto accept(AuthUser auth, Long quotationId) {
        Actor actor = support.customer(auth);
        Booking b = lockBookingOf(actor, quotationId);
        Quotation q = waiting(b, quotationId);
        if (q.getValidUntil().isBefore(support.today())) {
            throw ApiException.conflict("QUOTATION_EXPIRED", "This quotation expired on "
                    + BookingSupport.day(q.getValidUntil()) + ". Ask the vendor to send a new one.");
        }
        support.requireNoConflict(b);
        q.setStatus(QuotationStatus.ACCEPTED);
        b.setAcceptedQuotation(q);
        b.setAgreedAmount(q.getAmount());
        b.setAdvanceAmount(q.getAdvanceAmount().signum() > 0 ? q.getAdvanceAmount() : null);
        support.move(b, BookingStatus.ACCEPTED, actor.user(), null, HistoryNote.QUOTATION_ACCEPTED, q.getVersionNo());
        support.refreshPayments(b);
        support.notifyVendor(b, NotificationType.BOOKING_ACCEPTED, NotificationMessage.of("quotation.accepted")
                .text("ref", b.getBookingRef()).text("customer", b.getCustomer().getFullName())
                .money("amount", q.getAmount()));
        return support.detail(b, actor);
    }

    /** Declining closes the request (REJECTED). The vendor can revise before that, if asked in messages. */
    public BookingDetailDto decline(AuthUser auth, Long quotationId, String reason) {
        Actor actor = support.customer(auth);
        Booking b = lockBookingOf(actor, quotationId);
        Quotation q = waiting(b, quotationId);
        String why = reason.trim();
        q.setStatus(QuotationStatus.DECLINED);
        b.setRejectionReason(why);
        // The note keeps only the customer's words; the app writes "Quotation v2 declined" in the reader's language.
        support.move(b, BookingStatus.REJECTED, actor.user(), why, HistoryNote.QUOTATION_DECLINED, q.getVersionNo());
        support.refreshPayments(b);
        support.notifyVendor(b, NotificationType.QUOTATION_DECLINED, NotificationMessage.of("quotation.declined")
                .text("ref", b.getBookingRef()).text("customer", b.getCustomer().getFullName()).text("reason", why));
        return support.detail(b, actor);
    }

    private Booking lockBookingOf(Actor actor, Long quotationId) {
        Long bookingId = quotations.bookingIdOf(quotationId).orElseThrow(() -> ApiException.notFound("Quotation"));
        return support.loadForUpdate(actor, bookingId, "Quotation");
    }

    /** The quotation, if it is the one the customer is being asked about now. */
    private Quotation waiting(Booking b, Long quotationId) {
        Quotation q = quotations.findById(quotationId).orElseThrow(() -> ApiException.notFound("Quotation"));
        if (q.getStatus() != QuotationStatus.SENT || b.getStatus() != BookingStatus.QUOTATION_SENT) {
            throw ApiException.conflict("QUOTATION_NOT_OPEN", "This quotation is no longer waiting for an answer.");
        }
        return q;
    }
}
