package com.eventora.quotation;

import com.eventora.booking.Booking;
import com.eventora.common.persistence.BaseEntity;
import com.eventora.user.User;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A vendor's priced offer for a booking. A new version supersedes the one still waiting. */
@Getter
@Setter
@Entity
@Table(name = "quotations")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Quotation extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Column(name = "version_no", nullable = false)
    private int versionNo;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(name = "advance_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal advanceAmount = BigDecimal.ZERO;

    @Column(columnDefinition = "text")
    private String terms;

    @Column(name = "valid_until", nullable = false)
    private LocalDate validUntil;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private QuotationStatus status = QuotationStatus.SENT;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @OneToMany(mappedBy = "quotation", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    private List<QuotationLineItem> lineItems = new ArrayList<>();

    public Quotation(Booking booking, int versionNo, BigDecimal amount, BigDecimal advanceAmount, LocalDate validUntil,
                     User createdBy) {
        this.booking = booking;
        this.versionNo = versionNo;
        this.amount = amount;
        this.advanceAmount = advanceAmount;
        this.validUntil = validUntil;
        this.createdBy = createdBy;
    }

    public void addLineItem(String label, BigDecimal itemAmount) {
        lineItems.add(new QuotationLineItem(this, lineItems.size() + 1, label, itemAmount));
    }

    /** SENT and still within its valid-until date. */
    public boolean isOpen(LocalDate today) {
        return status == QuotationStatus.SENT && !validUntil.isBefore(today);
    }

    /** The status to show: a SENT quotation past its date shows as EXPIRED. */
    public QuotationStatus effectiveStatus(LocalDate today) {
        return status == QuotationStatus.SENT && validUntil.isBefore(today) ? QuotationStatus.EXPIRED : status;
    }
}
