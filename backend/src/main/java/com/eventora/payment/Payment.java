package com.eventora.payment;

import com.eventora.booking.Booking;
import com.eventora.common.persistence.BaseEntity;
import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A simulated payment record. No money moves through Eventora; this only tracks what was paid. */
@Getter
@Setter
@Entity
@Table(name = "payments")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Payment extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentKind kind;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentRecordStatus status;

    @Column(length = 100)
    private String reference;

    @Column(length = 300)
    private String note;

    @Column(name = "paid_at", nullable = false)
    private Instant paidAt;

    /** When the payment counted as received: set on CONFIRMED, null otherwise (a CHECK keeps the two together). */
    @Setter(AccessLevel.NONE)
    @Column(name = "confirmed_at")
    private Instant confirmedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "refund_of_id")
    private Payment refundOf;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recorded_by")
    private User recordedBy;

    @Column(name = "is_demo", nullable = false)
    private boolean demo;

    public Payment(Booking booking, BigDecimal amount, PaymentKind kind, PaymentMethod method,
                   PaymentRecordStatus status, Instant paidAt, User recordedBy) {
        this.booking = booking;
        this.amount = amount;
        this.kind = kind;
        this.method = method;
        this.status = status;
        this.paidAt = paidAt;
        this.recordedBy = recordedBy;
        this.demo = booking.isDemo();
        this.confirmedAt = status == PaymentRecordStatus.CONFIRMED ? paidAt : null;
    }

    /** The vendor confirms a payment the customer recorded. */
    public void confirm(Instant when) {
        this.status = PaymentRecordStatus.CONFIRMED;
        this.confirmedAt = when;
    }

    public boolean isRefund() {
        return kind == PaymentKind.REFUND;
    }

    public boolean isConfirmed() {
        return status == PaymentRecordStatus.CONFIRMED;
    }
}
