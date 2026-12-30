package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.BookingDto;
import com.eventora.booking.BookingDtos.HistoryDto;
import com.eventora.booking.BookingDtos.PaymentDto;
import com.eventora.booking.BookingDtos.QuotationDto;
import com.eventora.booking.BookingDtos.UpiPayeeDto;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.message.MessageRepository;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationTexts;
import com.eventora.notification.NotificationType;
import com.eventora.payment.Payment;
import com.eventora.payment.PaymentRepository;
import com.eventora.payment.PaymentStatusCalculator;
import com.eventora.quotation.Quotation;
import com.eventora.quotation.QuotationRepository;
import com.eventora.quotation.QuotationStatus;
import com.eventora.review.ReviewRepository;
import com.eventora.user.User;
import com.eventora.user.UserService;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Shared steps of the booking workflow: who is asking, loading a booking they are a party to,
 * status moves with history, payment totals, notifications and building responses.
 */
@Component
@RequiredArgsConstructor
class BookingSupport {

    /** The signed-in party. {@code vendor} is set only for vendors. */
    record Actor(User user, Party party, VendorProfile vendor) {
    }

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH);

    private final UserService users;
    private final VendorProfileRepository vendorProfiles;
    private final BookingRepository bookings;
    private final BookingStatusHistoryRepository history;
    private final QuotationRepository quotations;
    private final PaymentRepository payments;
    private final MessageRepository messages;
    private final NotificationService notifications;
    private final ReviewRepository reviews;
    private final Clock clock;

    Actor actor(AuthUser auth) {
        User user = users.requireActive(auth.id());
        return switch (user.getRole()) {
            case CUSTOMER -> new Actor(user, Party.CUSTOMER, null);
            case VENDOR -> new Actor(user, Party.VENDOR, vendorProfiles.findByUserId(user.getId())
                    .orElseThrow(() -> ApiException.forbidden("VENDOR_PROFILE_MISSING",
                            "Set up your vendor profile first.")));
            default -> throw ApiException.forbidden("FORBIDDEN", "You do not have permission to do this.");
        };
    }

    Actor vendor(AuthUser auth) {
        return require(actor(auth), Party.VENDOR);
    }

    Actor customer(AuthUser auth) {
        return require(actor(auth), Party.CUSTOMER);
    }

    private static Actor require(Actor actor, Party party) {
        if (actor.party() != party) {
            throw ApiException.forbidden("FORBIDDEN", "Only the " + party.name().toLowerCase(Locale.ROOT)
                    + " of a booking can do this.");
        }
        return actor;
    }

    void requireApproved(Actor actor) {
        if (!actor.vendor().isApproved()) {
            throw ApiException.forbidden("VENDOR_NOT_APPROVED",
                    "Your vendor profile is not approved yet, so you cannot quote, accept or confirm bookings.");
        }
    }

    /** A booking the actor is a party to. Anyone else gets 404, so booking ids do not leak. */
    Booking load(Actor actor, Long bookingId) {
        return bookings.findWithDetailsById(bookingId)
                .filter(b -> isParty(b, actor))
                .orElseThrow(() -> ApiException.notFound("Booking"));
    }

    /**
     * Locks the booking row first (see {@link BookingRepository#lockById}), then loads it, so the
     * state read is the latest committed one. Use for every change to a booking.
     */
    Booking loadForUpdate(Actor actor, Long bookingId) {
        return loadForUpdate(actor, bookingId, "Booking");
    }

    /** As {@link #loadForUpdate(Actor, Long)}; {@code what} names the thing reported as not found. */
    Booking loadForUpdate(Actor actor, Long bookingId, String what) {
        bookings.lockById(bookingId);
        return bookings.findWithDetailsById(bookingId)
                .filter(b -> isParty(b, actor))
                .orElseThrow(() -> ApiException.notFound(what));
    }

    static boolean isParty(Booking b, Actor actor) {
        return actor.party() == Party.CUSTOMER
                ? b.getCustomer().getId().equals(actor.user().getId())
                : b.getVendorProfile().getId().equals(actor.vendor().getId());
    }

    /** Checks the move against {@link BookingStateMachine}, applies it and writes a history row. */
    void move(Booking b, BookingStatus to, User by, String note) {
        move(b, to, by, note, null, null);
    }

    /** As {@link #move(Booking, BookingStatus, User, String)}, with a note from the server about a quotation. */
    void move(Booking b, BookingStatus to, User by, String note, HistoryNote code, Integer quotationVersion) {
        BookingStatus from = b.getStatus();
        BookingStateMachine.check(from, to);
        b.setStatus(to);
        Instant now = clock.instant();
        switch (to) {
            case CONFIRMED -> b.setConfirmedAt(now);
            case COMPLETED -> b.setCompletedAt(now);
            case CANCELLED -> b.setCancelledAt(now);
            default -> {
            }
        }
        history.save(new BookingStatusHistory(b, from, to, by, truncate(note, 500), code, quotationVersion));
    }

    /** Writes the first history row of a new booking (no status, then REQUESTED). */
    void recordCreated(Booking b, User by) {
        history.save(new BookingStatusHistory(b, null, b.getStatus(), by, null));
    }

    /** Quotations still waiting for the customer become WITHDRAWN (the booking was closed). */
    void withdrawWaitingQuotations(Booking b) {
        quotations.findByBookingIdAndStatus(b.getId(), QuotationStatus.SENT)
                .forEach(q -> q.setStatus(QuotationStatus.WITHDRAWN));
    }

    /** Refuses with 409 BOOKING_CONFLICT if the vendor already has a confirmed booking overlapping this one. */
    void requireNoConflict(Booking b) {
        if (bookings.existsOverlap(b.getVendorProfile().getId(), BookingStatus.CONFIRMED, b.getStartAt(), b.getEndAt())) {
            throw conflict();
        }
    }

    static ApiException conflict() {
        return ApiException.conflict("BOOKING_CONFLICT",
                "The vendor already has a confirmed booking at this time.");
    }

    /** Recalculates paid and refunded totals from confirmed payments, then the payment status. */
    void refreshPayments(Booking b) {
        BigDecimal paid = BigDecimal.ZERO;
        BigDecimal refunded = BigDecimal.ZERO;
        for (Payment p : payments.findByBookingIdOrderByIdAsc(b.getId())) {
            if (!p.isConfirmed()) {
                continue;
            }
            if (p.isRefund()) {
                refunded = refunded.add(p.getAmount());
            } else {
                paid = paid.add(p.getAmount());
            }
        }
        b.setAmountPaid(paid.setScale(2, RoundingMode.UNNECESSARY));
        b.setAmountRefunded(refunded.setScale(2, RoundingMode.UNNECESSARY));
        b.setPaymentStatus(PaymentStatusCalculator.calculate(b.getStatus(), b.getAgreedAmount(), b.getAdvanceAmount(),
                b.getAmountPaid(), b.getAmountRefunded()));
    }

    // ----- Notifications -----

    // Each one is shown in the reader's language (see i18n/notifications.properties).

    void notifyCustomer(Booking b, NotificationType type, NotificationMessage message) {
        notifications.send(b.getCustomer().getId(), type, message, "/app/bookings/" + b.getId(), b.getId());
    }

    void notifyVendor(Booking b, NotificationType type, NotificationMessage message) {
        notifications.send(b.getVendorProfile().getUser().getId(), type, message, "/vendor/bookings/" + b.getId(),
                b.getId());
    }

    /** Notifies whoever is not {@code actor}. */
    void notifyOther(Booking b, Actor actor, NotificationType type, NotificationMessage message) {
        if (actor.party() == Party.CUSTOMER) {
            notifyVendor(b, type, message);
        } else {
            notifyCustomer(b, type, message);
        }
    }

    void notifyOtherCollapsed(Booking b, Actor actor, NotificationType type, NotificationMessage message) {
        boolean toVendor = actor.party() == Party.CUSTOMER;
        Long userId = toVendor ? b.getVendorProfile().getUser().getId() : b.getCustomer().getId();
        String link = (toVendor ? "/vendor/bookings/" : "/app/bookings/") + b.getId();
        notifications.sendCollapsed(userId, type, message, link, b.getId());
    }

    static String truncate(String text, int max) {
        return text == null || text.length() <= max ? text : text.substring(0, max - 1) + "…";
    }

    static String day(LocalDate date) {
        return DAY.format(date);
    }

    static String rupees(BigDecimal amount) {
        return NotificationTexts.rupees(amount);
    }

    static String who(Booking b, Actor actor) {
        return actor.party() == Party.CUSTOMER ? b.getCustomer().getFullName() : b.getVendorProfile().getBusinessName();
    }

    // ----- Responses -----

    LocalDate today() {
        return IndiaTime.today(clock);
    }

    Set<BookingAction> actions(Booking b, Actor actor, Quotation waiting) {
        boolean reviewed = actor.party() == Party.CUSTOMER && b.getStatus() == BookingStatus.COMPLETED
                && reviews.existsByBookingId(b.getId());
        return BookingRules.actionsFor(b, actor.party(), waiting, reviewed, today(), clock.instant());
    }

    BookingDto summary(Booking b, Actor actor, Quotation waiting, long unread) {
        return BookingDto.from(b, unread, actions(b, actor, waiting));
    }

    BookingDetailDto detail(Booking b, Actor actor) {
        LocalDate today = today();
        List<Quotation> all = quotations.findAllOfBooking(b.getId());
        Quotation waiting = all.stream().filter(q -> q.getStatus() == QuotationStatus.SENT).findFirst().orElse(null);
        long unread = messages.countUnread(List.of(b.getId()), actor.user().getId()).stream()
                .mapToLong(MessageRepository.UnreadCount::getUnread).sum();
        List<QuotationDto> quotationDtos = all.stream().map(q -> QuotationDto.from(q, today)).toList();
        BookingDto booking = summary(b, actor, waiting, unread);
        return new BookingDetailDto(booking, quotationDtos, historyDtos(b), paymentDtos(b), upiPayee(b, actor, booking));
    }

    /**
     * The vendor's UPI ID, for the booking's customer while they can record a payment. Not for a
     * vendor who is no longer approved or whose account is suspended, and never for demo vendors
     * (anyone can sign in to those, so the database doesn't let them have one).
     */
    static UpiPayeeDto upiPayee(Booking b, Actor actor, BookingDto booking) {
        VendorProfile vendor = b.getVendorProfile();
        boolean due = actor.party() == Party.CUSTOMER && booking.actions().contains(BookingAction.RECORD_PAYMENT);
        if (!due || vendor.getUpiId() == null || !vendor.isApproved() || vendor.isDemo()
                || vendor.getUser().isDemo() || vendor.getUser().isSuspended()) {
            return null;
        }
        return new UpiPayeeDto(vendor.getUpiId(), vendor.getBusinessName());
    }

    List<HistoryDto> historyDtos(Booking b) {
        return history.findByBookingIdOrderByIdAsc(b.getId()).stream().map(h -> HistoryDto.from(h, b)).toList();
    }

    List<PaymentDto> paymentDtos(Booking b) {
        List<Payment> all = payments.findByBookingIdOrderByIdAsc(b.getId());
        Map<Long, BigDecimal> refundedPerPayment = new HashMap<>();
        for (Payment p : all) {
            if (p.isRefund() && p.isConfirmed()) {
                refundedPerPayment.merge(p.getRefundOf().getId(), p.getAmount(), BigDecimal::add);
            }
        }
        return all.stream().map(p -> PaymentDto.from(p, b, refundable(p, refundedPerPayment))).toList();
    }

    static BigDecimal refundable(Payment p, Map<Long, BigDecimal> refundedPerPayment) {
        if (p.isRefund() || !p.isConfirmed()) {
            return BigDecimal.ZERO.setScale(2);
        }
        return p.getAmount().subtract(refundedPerPayment.getOrDefault(p.getId(), BigDecimal.ZERO));
    }
}
