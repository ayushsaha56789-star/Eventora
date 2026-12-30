package com.eventora.vendor;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** A city the vendor serves in addition to (or including) its base city. */
@Getter
@Entity
@Table(name = "vendor_service_areas")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VendorServiceArea extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_profile_id", nullable = false)
    private VendorProfile vendorProfile;

    @Column(nullable = false, length = 80)
    private String city;

    VendorServiceArea(VendorProfile vendorProfile, String city) {
        this.vendorProfile = vendorProfile;
        this.city = city;
    }

    /** Fixes the spelling or capitals of the same city (the profile form). */
    void setCity(String city) {
        this.city = city;
    }
}
