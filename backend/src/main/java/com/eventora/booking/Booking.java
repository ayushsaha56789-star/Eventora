package com.eventora.booking;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import com.eventora.payment.PaymentStatus;
import com.eventora.quotation.Quotation;
import com.eventora.user.User;
import com.eventora.vendor.PriceUnit;
import com.eventora.vendor.ServicePackage;
import com.eventora.vendor.VendorProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A customer's request to a vendor for one event, and everything agreed after it. Change the status
 * only through {@code BookingService}, which checks {@link BookingStateMachine} and writes history.
 */
@Getter
@Setter
@Entity
@Table(name = "bookings")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Booking extends BaseEntity {

    @Column(name = "booking_ref", nullable = false, length = 20, unique = true)
    private String bookingRef;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false)
    private Event event;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_id", nullable = false)
    private User customer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_profile_id", nullable = false)
    private VendorProfile vendorProfile;

    /** Null for a quotation enquiry that is not tied to a package. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "package_id")
    private ServicePackage servicePackage;

    @Column(name = "package_name", length = 120)
    private String packageName;

    @Column(name = "package_price", precision = 12, scale = 2)
    private BigDecimal packagePrice;

    @Enumerated(EnumType.STRING)
    @Column(name = "package_price_unit", length = 20)
    private PriceUnit packagePriceUnit;

    @Column(name = "start_at", nullable = false)
    private Instant startAt;

    @Column(name = "end_at", nullable = false)
    private Instant endAt;

    @Column(name = "all_day", nullable = false)
    private boolean allDay;

    @Column(name = "guest_count")
    private Integer guestCount;

    @Column(name = "customer_note", columnDefinition = "text")
    private String customerNote;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private BookingStatus status = BookingStatus.REQUESTED;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status", nullable = false, length = 20)
    private PaymentStatus paymentStatus = PaymentStatus.NOT_REQUIRED;

    @Column(name = "estimated_amount", precision = 12, scale = 2)
    private BigDecimal estimatedAmount;

    @Column(name = "agreed_amount", precision = 12, scale = 2)
    private BigDecimal agreedAmount;

    @Column(name = "advance_amount", precision = 12, scale = 2)
    private BigDecimal advanceAmount;

    @Column(name = "amount_paid", nullable = false, precision = 12, scale = 2)
    private BigDecimal amountPaid = BigDecimal.ZERO;

    @Column(name = "amount_refunded", nullable = false, precision = 12, scale = 2)
    private BigDecimal amountRefunded = BigDecimal.ZERO;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "accepted_quotation_id")
    private Quotation acceptedQuotation;

    @Column(name = "rejection_reason", length = 500)
    private String rejectionReason;

    @Enumerated(EnumType.STRING)
    @Column(name = "cancelled_by", length = 20)
    private Party cancelledBy;

    @Column(name = "cancel_reason", length = 500)
    private String cancelReason;

    @Column(name = "confirmed_at")
    private Instant confirmedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "is_demo", nullable = false)
    private boolean demo;

    @Version
    @Column(nullable = false)
    private long version;

    public Booking(String bookingRef, Event event, User customer, VendorProfile vendorProfile,
                   Instant startAt, Instant endAt, boolean allDay) {
        this.bookingRef = bookingRef;
        this.event = event;
        this.customer = customer;
        this.vendorProfile = vendorProfile;
        this.startAt = startAt;
        this.endAt = endAt;
        this.allDay = allDay;
    }

    /** Agreed amount minus what has been paid (net of refunds), never below zero. Null if nothing is agreed. */
    public BigDecimal balanceDue() {
        if (agreedAmount == null) {
            return null;
        }
        BigDecimal due = agreedAmount.subtract(amountPaid.subtract(amountRefunded));
        return due.signum() < 0 ? BigDecimal.ZERO.setScale(2) : due;
    }

    public boolean isCustomer(Long userId) {
        return customer.getId().equals(userId);
    }
}
