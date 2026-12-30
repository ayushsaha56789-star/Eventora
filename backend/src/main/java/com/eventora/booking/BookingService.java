package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.availability.VendorAvailabilityRepository;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.BookingDto;
import com.eventora.booking.BookingDtos.CreateBookingRequest;
import com.eventora.booking.BookingDtos.HistoryDto;
import com.eventora.booking.BookingSupport.Actor;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.Event;
import com.eventora.event.EventService;
import com.eventora.event.EventStatus;
import com.eventora.message.MessageRepository;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationType;
import com.eventora.quotation.Quotation;
import com.eventora.quotation.QuotationRepository;
import com.eventora.quotation.QuotationStatus;
import com.eventora.vendor.ServicePackage;
import com.eventora.vendor.ServicePackageRepository;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VendorService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Booking requests and their status changes. Every move is checked by {@link BookingStateMachine};
 * who may make it is checked here, following {@link BookingRules}.
 *
 * <p>Double booking is prevented three ways: requests and acceptances are refused if they overlap a
 * confirmed booking; confirming locks the vendor row and checks again, so two confirmations for the
 * same vendor run one after the other; and the {@code ex_bookings_vendor_slot} exclusion constraint
 * refuses overlapping CONFIRMED rows even if application code is bypassed.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class BookingService {

    public static final int MAX_OPEN_REQUESTS_PER_EVENT = 30;
    /** Largest amount the NUMERIC(12,2) columns hold; larger estimates are left for a quotation. */
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("9999999999.99");
    private static final String REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final SecureRandom random = new SecureRandom();

    private final BookingSupport support;
    private final BookingRepository bookings;
    private final EventService events;
    private final VendorService vendors;
    private final VendorProfileRepository vendorProfiles;
    private final ServicePackageRepository packages;
    private final VendorAvailabilityRepository availability;
    private final QuotationRepository quotations;
    private final MessageRepository messages;
    private final Clock clock;

    /** A slot in time. {@code timed} is true when both a start and an end time were given. */
    record Slot(Instant startAt, Instant endAt, boolean allDay, boolean timed) {
    }

    // ----- Create -----

    public BookingDetailDto create(AuthUser auth, CreateBookingRequest request) {
        Actor actor = support.customer(auth);
        Event event = events.requireEditable(actor.user().getId(), request.eventId());
        if (event.getStatus() != EventStatus.PLANNING) {
            throw ApiException.conflict("EVENT_CLOSED", "This event is no longer being planned.");
        }
        LocalDate today = IndiaTime.today(clock);
        if (event.getEventDate().isBefore(today)) {
            throw ApiException.conflict("EVENT_IN_PAST", "This event's date has passed. Change the date first.");
        }
        VendorProfile vendor = vendors.findApproved(request.vendorSlug());
        // The demo accounts are shared and their passwords are public: they try booking on the demo
        // vendors only, so a real vendor never gets requests or messages from them.
        if (actor.user().isDemo() && !vendor.isDemo()) {
            throw ApiException.forbidden("DEMO_BOOKING",
                    "Demo accounts can book only the demo vendors. Create your own account to book this vendor.");
        }
        ServicePackage pkg = request.packageId() == null ? null : activePackageOf(vendor, request.packageId());
        Integer guests = request.guestCount() != null ? request.guestCount() : event.getGuestCount();
        checkGuests(pkg, guests);

        boolean ownTimes = request.startTime() != null || request.endTime() != null;
        Slot slot = slot(event.getEventDate(), ownTimes ? request.startTime() : event.getStartTime(),
                ownTimes ? request.endTime() : event.getEndTime());
        if (!slot.allDay() && !slot.startAt().isAfter(clock.instant())) {
            throw ApiException.invalidFields(Map.of("startTime", "This start time has already passed."));
        }
        if (availability.existsByVendorProfileIdAndDay(vendor.getId(), event.getEventDate())) {
            throw ApiException.conflict("VENDOR_UNAVAILABLE", "The vendor is not taking bookings on this day.");
        }
        if (bookings.existsOverlap(vendor.getId(), BookingStatus.CONFIRMED, slot.startAt(), slot.endAt())) {
            throw BookingSupport.conflict();
        }
        boolean duplicate = pkg == null
                ? bookings.existsByEventIdAndVendorProfileIdAndServicePackageIsNullAndStatusIn(event.getId(),
                vendor.getId(), BookingStatus.OPEN)
                : bookings.existsByEventIdAndVendorProfileIdAndServicePackageIdAndStatusIn(event.getId(),
                vendor.getId(), pkg.getId(), BookingStatus.OPEN);
        if (duplicate) {
            throw ApiException.conflict("DUPLICATE_REQUEST",
                    "You already have an open request to this vendor for this event.");
        }
        if (bookings.countByEventIdAndStatusIn(event.getId(), BookingStatus.OPEN) >= MAX_OPEN_REQUESTS_PER_EVENT) {
            throw ApiException.conflict("REQUEST_LIMIT",
                    "An event can have up to " + MAX_OPEN_REQUESTS_PER_EVENT + " open booking requests.");
        }

        Booking b = new Booking(newRef(), event, actor.user(), vendor, slot.startAt(), slot.endAt(), slot.allDay());
        b.setGuestCount(guests);
        b.setCustomerNote(blankToNull(request.note()));
        b.setDemo(vendor.isDemo());
        if (pkg != null) {
            b.setServicePackage(pkg);
            b.setPackageName(pkg.getName());
            b.setPackagePrice(pkg.getPrice());
            b.setPackagePriceUnit(pkg.getPriceUnit());
            b.setEstimatedAmount(estimate(pkg, guests, slot));
        }
        bookings.saveAndFlush(b);
        support.recordCreated(b, actor.user());

        NotificationMessage requested = pkg == null ? NotificationMessage.of("booking.requested.quotation")
                : NotificationMessage.of("booking.requested.package").text("package", pkg.getName());
        support.notifyVendor(b, NotificationType.BOOKING_REQUESTED, requested.text("ref", b.getBookingRef())
                .text("customer", actor.user().getFullName()).text("event", event.getTitle())
                .date("day", event.getEventDate()));
        return support.detail(b, actor);
    }

    // ----- Read -----

    @Transactional(readOnly = true)
    public PageResponse<BookingDto> list(AuthUser auth, BookingStatus status, Long eventId, int page, int size) {
        Actor actor = support.actor(auth);
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        Page<Booking> result;
        if (actor.party() == Party.CUSTOMER) {
            Long id = actor.user().getId();
            if (eventId != null) {
                // 404 unless the customer is a member of the event, like the event endpoints.
                events.get(id, eventId);
                result = status == null ? bookings.findByCustomerIdAndEventId(id, eventId, pageable)
                        : bookings.findByCustomerIdAndEventIdAndStatus(id, eventId, status, pageable);
            } else {
                result = status == null ? bookings.findByCustomerId(id, pageable)
                        : bookings.findByCustomerIdAndStatus(id, status, pageable);
            }
        } else {
            if (eventId != null) {
                throw ApiException.invalidFields(Map.of("eventId", "Only customers can list bookings by event."));
            }
            Long id = actor.vendor().getId();
            result = status == null ? bookings.findByVendorProfileId(id, pageable)
                    : bookings.findByVendorProfileIdAndStatus(id, status, pageable);
        }
        List<Long> ids = result.getContent().stream().map(Booking::getId).toList();
        Map<Long, Long> unread = ids.isEmpty() ? Map.of() : messages.countUnread(ids, actor.user().getId()).stream()
                .collect(Collectors.toMap(MessageRepository.UnreadCount::getBookingId,
                        MessageRepository.UnreadCount::getUnread));
        Map<Long, Quotation> waiting = ids.isEmpty() ? Map.of()
                : quotations.findByBookingIdInAndStatus(ids, QuotationStatus.SENT).stream()
                .collect(Collectors.toMap(q -> q.getBooking().getId(), Function.identity(), (a, b) -> a));
        return PageResponse.of(result, b -> support.summary(b, actor, waiting.get(b.getId()),
                unread.getOrDefault(b.getId(), 0L)));
    }

    @Transactional(readOnly = true)
    public BookingDetailDto detail(AuthUser auth, Long id) {
        Actor actor = support.actor(auth);
        return support.detail(support.load(actor, id), actor);
    }

    @Transactional(readOnly = true)
    public List<HistoryDto> history(AuthUser auth, Long id) {
        Actor actor = support.actor(auth);
        return support.historyDtos(support.load(actor, id));
    }

    // ----- Vendor moves -----

    /** Accepts a package request at its estimated price. Requests without a known price need a quotation. */
    public BookingDetailDto accept(AuthUser auth, Long id) {
        Actor actor = support.vendor(auth);
        Booking b = support.loadForUpdate(actor, id);
        support.requireApproved(actor);
        if (b.getStatus() == BookingStatus.QUOTATION_SENT) {
            throw ApiException.conflict("QUOTATION_PENDING",
                    "A quotation is waiting for the customer. Send a revised quotation to change it.");
        }
        BookingStateMachine.check(b.getStatus(), BookingStatus.ACCEPTED);
        if (b.getEstimatedAmount() == null) {
            throw ApiException.conflict("QUOTATION_REQUIRED",
                    "This request has no fixed price. Send a quotation instead.");
        }
        support.requireNoConflict(b);
        b.setAgreedAmount(b.getEstimatedAmount());
        b.setAdvanceAmount(null);
        support.move(b, BookingStatus.ACCEPTED, actor.user(), null);
        support.refreshPayments(b);
        support.notifyCustomer(b, NotificationType.BOOKING_ACCEPTED, NotificationMessage.of("booking.accepted")
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                .money("amount", b.getAgreedAmount()));
        return support.detail(b, actor);
    }

    public BookingDetailDto reject(AuthUser auth, Long id, String reason) {
        Actor actor = support.vendor(auth);
        Booking b = support.loadForUpdate(actor, id);
        BookingStateMachine.check(b.getStatus(), BookingStatus.REJECTED);
        String why = reason.trim();
        support.withdrawWaitingQuotations(b);
        b.setRejectionReason(why);
        support.move(b, BookingStatus.REJECTED, actor.user(), why);
        support.refreshPayments(b);
        support.notifyCustomer(b, NotificationType.BOOKING_REJECTED, NotificationMessage.of("booking.declined")
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                .text("reason", why));
        return support.detail(b, actor);
    }

    /**
     * Confirms an accepted booking. Locks the vendor row first, so concurrent confirmations for the
     * same vendor are serialised and the overlap check sees the other one's result.
     */
    public BookingDetailDto confirm(AuthUser auth, Long id) {
        Actor actor = support.vendor(auth);
        Booking b = support.loadForUpdate(actor, id);
        support.requireApproved(actor);
        BookingStateMachine.check(b.getStatus(), BookingStatus.CONFIRMED);
        vendorProfiles.lockById(b.getVendorProfile().getId());
        if (availability.existsByVendorProfileIdAndDay(b.getVendorProfile().getId(), IndiaTime.dateOf(b.getStartAt()))) {
            throw ApiException.conflict("VENDOR_UNAVAILABLE", "You have blocked this day. Unblock it to confirm.");
        }
        support.requireNoConflict(b);
        support.move(b, BookingStatus.CONFIRMED, actor.user(), null);
        // Flush now so the exclusion constraint is checked inside this call (mapped to BOOKING_CONFLICT).
        bookings.flush();
        support.notifyCustomer(b, NotificationType.BOOKING_CONFIRMED, NotificationMessage.of("booking.confirmed")
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName())
                .date("day", IndiaTime.dateOf(b.getStartAt())));
        return support.detail(b, actor);
    }

    public BookingDetailDto complete(AuthUser auth, Long id) {
        Actor actor = support.vendor(auth);
        Booking b = support.loadForUpdate(actor, id);
        BookingStateMachine.check(b.getStatus(), BookingStatus.COMPLETED);
        if (clock.instant().isBefore(b.getStartAt())) {
            throw ApiException.conflict("TOO_EARLY_TO_COMPLETE",
                    "A booking can be marked complete once it has started.");
        }
        support.move(b, BookingStatus.COMPLETED, actor.user(), null);
        support.notifyCustomer(b, NotificationType.BOOKING_COMPLETED, NotificationMessage.of("booking.completed")
                .text("ref", b.getBookingRef()).text("business", b.getVendorProfile().getBusinessName()));
        return support.detail(b, actor);
    }

    // ----- Either party -----

    /**
     * Customers may cancel any open booking; vendors may cancel accepted or confirmed ones (they reject
     * requests instead). Payments already made stay on record and can be refunded by the vendor.
     */
    public BookingDetailDto cancel(AuthUser auth, Long id, String reason) {
        Actor actor = support.actor(auth);
        Booking b = support.loadForUpdate(actor, id);
        if (actor.party() == Party.VENDOR
                && (b.getStatus() == BookingStatus.REQUESTED || b.getStatus() == BookingStatus.QUOTATION_SENT)) {
            throw ApiException.conflict("USE_REJECT", "Reject the request instead of cancelling it.");
        }
        BookingStateMachine.check(b.getStatus(), BookingStatus.CANCELLED);
        String why = reason.trim();
        support.withdrawWaitingQuotations(b);
        b.setCancelledBy(actor.party());
        b.setCancelReason(why);
        support.move(b, BookingStatus.CANCELLED, actor.user(), why);
        support.refreshPayments(b);
        support.notifyOther(b, actor, NotificationType.BOOKING_CANCELLED, NotificationMessage.of("booking.cancelled")
                .text("ref", b.getBookingRef()).text("who", BookingSupport.who(b, actor)).text("reason", why));
        return support.detail(b, actor);
    }

    // ----- Helpers -----

    private ServicePackage activePackageOf(VendorProfile vendor, Long packageId) {
        return packages.findById(packageId)
                .filter(p -> p.isActive() && p.getService().isActive()
                        && p.getService().getVendorProfile().getId().equals(vendor.getId()))
                .orElseThrow(() -> ApiException.notFound("Package"));
    }

    private static void checkGuests(ServicePackage pkg, Integer guests) {
        if (pkg == null) {
            return;
        }
        if (pkg.getPriceUnit() == com.eventora.vendor.PriceUnit.PER_GUEST && guests == null) {
            throw ApiException.invalidFields(Map.of("guestCount",
                    "This package is priced per guest. Enter the number of guests."));
        }
        if (guests != null && pkg.getMinGuests() != null && guests < pkg.getMinGuests()) {
            throw ApiException.invalidFields(Map.of("guestCount",
                    "This package needs at least " + pkg.getMinGuests() + " guests."));
        }
        if (guests != null && pkg.getMaxGuests() != null && guests > pkg.getMaxGuests()) {
            throw ApiException.invalidFields(Map.of("guestCount",
                    "This package is for up to " + pkg.getMaxGuests() + " guests."));
        }
    }

    /**
     * The booked period. No start time means the whole day (midnight to midnight in India); a start
     * time without an end runs to the end of the day.
     */
    static Slot slot(LocalDate date, LocalTime start, LocalTime end) {
        Instant nextMidnight = IndiaTime.startOfDay(date.plusDays(1));
        if (start == null && end != null) {
            throw ApiException.invalidFields(Map.of("startTime", "Enter a start time, or leave both times empty."));
        }
        if (start == null) {
            return new Slot(IndiaTime.startOfDay(date), nextMidnight, true, false);
        }
        if (end != null && !end.isAfter(start)) {
            throw ApiException.invalidFields(Map.of("endTime", "The end time must be after the start time."));
        }
        return new Slot(IndiaTime.at(date, start), end == null ? nextMidnight : IndiaTime.at(date, end), false,
                end != null);
    }

    /**
     * The price before any quotation, worked out in Java: fixed and per-day prices as they are,
     * per-guest price times guests, per-hour price times whole hours started. Null when it cannot be
     * worked out (no guest count, or no end time for an hourly package).
     */
    static BigDecimal estimate(ServicePackage pkg, Integer guests, Slot slot) {
        BigDecimal price = pkg.getPrice();
        BigDecimal amount = switch (pkg.getPriceUnit()) {
            case FIXED, PER_DAY -> price;
            case PER_GUEST -> guests == null ? null : price.multiply(BigDecimal.valueOf(guests));
            case PER_HOUR -> {
                if (!slot.timed()) {
                    yield null;
                }
                long minutes = Duration.between(slot.startAt(), slot.endAt()).toMinutes();
                yield price.multiply(BigDecimal.valueOf((minutes + 59) / 60));
            }
        };
        if (amount == null || amount.compareTo(MAX_AMOUNT) > 0) {
            return null;
        }
        return amount.setScale(2, RoundingMode.HALF_UP);
    }

    private String newRef() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder ref = new StringBuilder("EVT-");
            for (int i = 0; i < 6; i++) {
                ref.append(REF_ALPHABET.charAt(random.nextInt(REF_ALPHABET.length())));
            }
            if (!bookings.existsByBookingRef(ref.toString())) {
                return ref.toString();
            }
        }
        throw new IllegalStateException("Could not generate a unique booking reference");
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
