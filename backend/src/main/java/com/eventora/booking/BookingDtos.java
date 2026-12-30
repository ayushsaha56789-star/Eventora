package com.eventora.booking;

import com.eventora.booking.BookingSupport.Actor;
import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.common.time.IndiaTime;
import com.eventora.common.validation.PlainText;
import com.eventora.event.Event;
import com.eventora.message.Message;
import com.eventora.payment.Payment;
import com.eventora.payment.PaymentKind;
import com.eventora.payment.PaymentMethod;
import com.eventora.payment.PaymentRecordStatus;
import com.eventora.payment.PaymentStatus;
import com.eventora.quotation.Quotation;
import com.eventora.quotation.QuotationStatus;
import com.eventora.vendor.PriceUnit;
import com.eventora.vendor.VendorProfile;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;

/**
 * Request and response shapes for bookings, quotations, payments and messages. Responses never carry
 * the other party's email, phone or address: the two sides talk through booking messages.
 */
public final class BookingDtos {

    private BookingDtos() {
    }

    // ----- Requests -----

    /**
     * A booking request. Leave {@code packageId} empty to ask for a quotation. Times default to the
     * event's times; no times means the whole day.
     */
    public record CreateBookingRequest(
            @NotNull Long eventId,
            @NotBlank @Size(max = 140) String vendorSlug,
            Long packageId,
            LocalTime startTime,
            LocalTime endTime,
            @Min(1) @Max(100_000) Integer guestCount,
            @Size(max = 1000) @PlainText String note) {
    }

    public record ReasonRequest(@NotBlank @Size(min = 3, max = 500) @PlainText String reason) {
    }

    public record LineItemRequest(
            @NotBlank @Size(max = 120) @PlainText(lines = false) String label,
            @NotNull @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal amount) {
    }

    /** If line items are given they must add up to {@code amount}. */
    public record QuotationRequest(
            @NotNull @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal advanceAmount,
            @NotNull LocalDate validUntil,
            @Size(max = 2000) @PlainText String terms,
            @Size(max = 20) List<@Valid @NotNull LineItemRequest> lineItems) {
    }

    public record RecordPaymentRequest(
            @NotNull @DecimalMin("0.01") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @NotNull PaymentKind kind,
            @NotNull PaymentMethod method,
            @Size(max = 100) @PlainText(lines = false) String reference,
            @Size(max = 300) @PlainText String note) {
    }

    public record RefundRequest(
            @NotNull @DecimalMin("0.01") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @NotNull PaymentMethod method,
            @Size(max = 100) @PlainText(lines = false) String reference,
            @Size(max = 300) @PlainText String note) {
    }

    public record NoteRequest(@Size(max = 300) @PlainText String note) {
    }

    public record MessageRequest(@NotBlank @Size(max = 2000) @PlainText String body) {
    }

    // ----- Responses -----

    public record EventPart(Long id, String title, String eventType, String eventTypeName, String customCategoryName,
                            LocalDate eventDate, String city, Integer guestCount) {
        static EventPart from(Event e) {
            return new EventPart(e.getId(), e.getTitle(), e.getEventCategory().getCode(), e.getEventCategory().getName(),
                    e.getCustomCategoryName(), e.getEventDate(), e.getCity(), e.getGuestCount());
        }
    }

    public record VendorPart(String slug, String businessName, String city, String coverImageUrl,
                             VendorCategoryDto primaryCategory, boolean demo) {
        static VendorPart from(VendorProfile v) {
            return new VendorPart(v.getSlug(), v.getBusinessName(), v.getCity(), v.getCoverImageUrl(),
                    VendorCategoryDto.from(v.getPrimaryCategory()), v.isDemo());
        }
    }

    /** The customer's name only. */
    public record CustomerPart(String name) {
    }

    /** The package as it was when the request was sent. */
    public record PackagePart(Long id, String name, BigDecimal price, PriceUnit priceUnit) {
    }

    /**
     * A booking as seen by one party. {@code date}, {@code startTime} and {@code endTime} are local
     * times in India ({@code endTime} is null when the booking runs to the end of the day).
     * {@code actions} lists what the caller may do next.
     */
    public record BookingDto(Long id, String bookingRef, BookingStatus status, PaymentStatus paymentStatus,
                             EventPart event, VendorPart vendor, CustomerPart customer, PackagePart servicePackage,
                             Instant startAt, Instant endAt, boolean allDay, LocalDate date, LocalTime startTime,
                             LocalTime endTime, Integer guestCount, BigDecimal estimatedAmount,
                             BigDecimal agreedAmount, BigDecimal advanceAmount, BigDecimal amountPaid,
                             BigDecimal amountRefunded, BigDecimal balanceDue, String customerNote,
                             String rejectionReason, Party cancelledBy, String cancelReason, Instant confirmedAt,
                             Instant completedAt, Instant cancelledAt, long unreadMessages,
                             Set<BookingAction> actions, boolean demo, Instant createdAt, Instant updatedAt) {

        static BookingDto from(Booking b, long unreadMessages, Set<BookingAction> actions) {
            PackagePart pkg = b.getPackageName() == null ? null
                    : new PackagePart(b.getServicePackage() == null ? null : b.getServicePackage().getId(),
                    b.getPackageName(), b.getPackagePrice(), b.getPackagePriceUnit());
            LocalDate date = IndiaTime.dateOf(b.getStartAt());
            LocalTime start = b.isAllDay() ? null : IndiaTime.timeOf(b.getStartAt());
            LocalTime end = b.isAllDay() || b.getEndAt().equals(IndiaTime.startOfDay(date.plusDays(1))) ? null
                    : IndiaTime.timeOf(b.getEndAt());
            BigDecimal balance = b.getStatus() == BookingStatus.CANCELLED || b.getStatus() == BookingStatus.REJECTED
                    ? null : b.balanceDue();
            return new BookingDto(b.getId(), b.getBookingRef(), b.getStatus(), b.getPaymentStatus(),
                    EventPart.from(b.getEvent()), VendorPart.from(b.getVendorProfile()),
                    new CustomerPart(b.getCustomer().getFullName()), pkg, b.getStartAt(), b.getEndAt(), b.isAllDay(),
                    date, start, end, b.getGuestCount(), b.getEstimatedAmount(), b.getAgreedAmount(),
                    b.getAdvanceAmount(), b.getAmountPaid(), b.getAmountRefunded(), balance, b.getCustomerNote(),
                    b.getRejectionReason(), b.getCancelledBy(), b.getCancelReason(), b.getConfirmedAt(),
                    b.getCompletedAt(), b.getCancelledAt(), unreadMessages, actions, b.isDemo(), b.getCreatedAt(),
                    b.getUpdatedAt());
        }
    }

    public record LineItemDto(String label, BigDecimal amount) {
    }

    /** {@code status} is EXPIRED for a SENT quotation past its valid-until date. */
    public record QuotationDto(Long id, Long bookingId, int versionNo, BigDecimal amount, BigDecimal advanceAmount,
                               String terms, LocalDate validUntil, QuotationStatus status,
                               List<LineItemDto> lineItems, Instant createdAt) {
        static QuotationDto from(Quotation q, LocalDate today) {
            return new QuotationDto(q.getId(), q.getBooking().getId(), q.getVersionNo(), q.getAmount(),
                    q.getAdvanceAmount(), q.getTerms(), q.getValidUntil(), q.effectiveStatus(today),
                    q.getLineItems().stream().map(i -> new LineItemDto(i.getLabel(), i.getAmount())).toList(),
                    q.getCreatedAt());
        }
    }

    /**
     * {@code changedBy} is CUSTOMER or VENDOR, or null if the account was deleted. {@code note} is what
     * a person wrote; {@code noteCode} (with {@code quotationVersion}) a note from the server, for the
     * app to write in the reader's language.
     */
    public record HistoryDto(BookingStatus fromStatus, BookingStatus toStatus, Party changedBy, String note,
                             HistoryNote noteCode, Integer quotationVersion, Instant createdAt) {
        static HistoryDto from(BookingStatusHistory h, Booking b) {
            return new HistoryDto(h.getFromStatus(), h.getToStatus(), partyOf(b, h.getChangedBy() == null ? null
                    : h.getChangedBy().getId()), h.getNote(), h.getNoteCode(), h.getQuotationVersion(),
                    h.getCreatedAt());
        }
    }

    /** {@code refundable} is what can still be refunded from a confirmed payment (zero otherwise). */
    public record PaymentDto(Long id, BigDecimal amount, PaymentKind kind, PaymentMethod method,
                             PaymentRecordStatus status, String reference, String note, Instant paidAt,
                             Long refundOfId, BigDecimal refundable, Party recordedBy, boolean demo,
                             Instant createdAt) {
        static PaymentDto from(Payment p, Booking b, BigDecimal refundable) {
            return new PaymentDto(p.getId(), p.getAmount(), p.getKind(), p.getMethod(), p.getStatus(),
                    p.getReference(), p.getNote(), p.getPaidAt(), p.getRefundOf() == null ? null : p.getRefundOf().getId(),
                    refundable, partyOf(b, p.getRecordedBy() == null ? null : p.getRecordedBy().getId()), p.isDemo(),
                    p.getCreatedAt());
        }
    }

    /**
     * {@code upi} is there only for the booking's customer while a payment is due, when the vendor
     * takes UPI payments: see {@link UpiPayeeDto}.
     */
    public record BookingDetailDto(BookingDto booking, List<QuotationDto> quotations, List<HistoryDto> history,
                                   List<PaymentDto> payments, @JsonInclude(JsonInclude.Include.NON_NULL) UpiPayeeDto upi) {
    }

    /**
     * Who to pay by UPI: the vendor's UPI ID and the name their UPI app should show. The customer's
     * UPI app moves the money; Eventora never sees it, so the customer records the payment after.
     */
    public record UpiPayeeDto(String upiId, String payeeName) {
    }

    /** {@code senderName} is the customer's name or the vendor's business name. */
    public record MessageDto(Long id, boolean mine, Party senderRole, String senderName, String body,
                             Instant createdAt, Instant readAt) {
        static MessageDto from(Message m, Booking b, Actor viewer) {
            Party sender = partyOf(b, m.getSender().getId());
            String name = sender == Party.CUSTOMER ? b.getCustomer().getFullName() : b.getVendorProfile().getBusinessName();
            return new MessageDto(m.getId(), m.getSender().getId().equals(viewer.user().getId()), sender, name,
                    m.getBody(), m.getCreatedAt(), m.getReadAt());
        }
    }

    static Party partyOf(Booking b, Long userId) {
        if (userId == null) {
            return null;
        }
        if (b.getCustomer().getId().equals(userId)) {
            return Party.CUSTOMER;
        }
        return b.getVendorProfile().getUser().getId().equals(userId) ? Party.VENDOR : null;
    }
}
