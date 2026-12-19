package com.eventora.catalog;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A service suggested for an event type, with its share of a typical budget
 * (table {@code event_category_services}). The percentages are sample estimates.
 */
@Getter
@Entity
@Table(name = "event_category_services")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SuggestedService extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_category_id", nullable = false)
    private EventCategory eventCategory;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_category_id", nullable = false)
    private VendorCategory vendorCategory;

    @Column(nullable = false)
    private boolean essential;

    @Column(name = "default_budget_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal defaultBudgetPercent;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
}
