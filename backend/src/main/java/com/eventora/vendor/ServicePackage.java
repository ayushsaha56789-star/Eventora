package com.eventora.vendor;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** A priced package for a service, with what it includes. */
@Getter
@Setter
@Entity
@Table(name = "service_packages")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ServicePackage extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "service_id", nullable = false)
    private ServiceOffering service;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(columnDefinition = "text")
    private String description;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal price;

    @Enumerated(EnumType.STRING)
    @Column(name = "price_unit", nullable = false, length = 20)
    private PriceUnit priceUnit = PriceUnit.FIXED;

    @Column(name = "min_guests")
    private Integer minGuests;

    @Column(name = "max_guests")
    private Integer maxGuests;

    @Column(name = "duration_hours", precision = 4, scale = 1)
    private BigDecimal durationHours;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(nullable = false, columnDefinition = "text[]")
    private List<String> inclusions = new ArrayList<>();

    @Column(name = "extra_charges", columnDefinition = "text")
    private String extraCharges;

    @Column(name = "cancellation_policy", columnDefinition = "text")
    private String cancellationPolicy;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "is_demo", nullable = false)
    private boolean demo;

    public ServicePackage(String name, BigDecimal price, PriceUnit priceUnit) {
        this.name = name;
        this.price = price;
        this.priceUnit = priceUnit;
    }
}
