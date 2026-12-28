package com.eventora.budget;

import com.eventora.catalog.VendorCategory;
import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One line of an event's budget split, such as "Catering: 1,20,000". When it is tied to a vendor
 * service type, bookings for that service count against it.
 */
@Getter
@Setter
@Entity
@Table(name = "budget_categories")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class BudgetCategory extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false, updatable = false)
    private Event event;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vendor_category_id")
    private VendorCategory vendorCategory;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(name = "allocated_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal allocatedAmount = BigDecimal.ZERO;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Version
    @Column(nullable = false)
    private long version;

    public BudgetCategory(Event event, String name) {
        this.event = event;
        this.name = name;
    }
}
