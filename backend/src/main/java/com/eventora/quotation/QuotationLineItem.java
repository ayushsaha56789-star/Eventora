package com.eventora.quotation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One priced line of a quotation, such as "Stage decoration". Lines add up to the quotation amount. */
@Getter
@Entity
@Table(name = "quotation_line_items")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class QuotationLineItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "quotation_id", nullable = false)
    private Quotation quotation;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false, length = 120)
    private String label;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    QuotationLineItem(Quotation quotation, int position, String label, BigDecimal amount) {
        this.quotation = quotation;
        this.position = position;
        this.label = label;
        this.amount = amount;
    }
}
