package com.eventora.shortlist;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import com.eventora.vendor.ServicePackage;
import com.eventora.vendor.VendorProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A vendor, or one of its packages, that a member put forward for an event. Who added it is kept
 * as the member's id and name when it was added, not a link: the record stays true after that
 * person leaves the event.
 */
@Getter
@Entity
@Table(name = "shortlist_items")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ShortlistItem extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false, updatable = false)
    private Event event;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_profile_id", nullable = false, updatable = false)
    private VendorProfile vendorProfile;

    /** Null: the vendor in general, no package chosen. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "package_id", updatable = false)
    private ServicePackage servicePackage;

    @Column(length = 300)
    private String note;

    @Column(name = "added_by_member_id", nullable = false, updatable = false)
    private Long addedByMemberId;

    @Column(name = "added_by_name", nullable = false, updatable = false, length = 120)
    private String addedByName;

    public ShortlistItem(Event event, VendorProfile vendorProfile, ServicePackage servicePackage, String note,
                         Long addedByMemberId, String addedByName) {
        this.event = event;
        this.vendorProfile = vendorProfile;
        this.servicePackage = servicePackage;
        this.note = note;
        this.addedByMemberId = addedByMemberId;
        this.addedByName = addedByName;
    }

    /** False once the vendor is no longer listed, or the package or its service is paused. */
    public boolean isAvailable() {
        if (!vendorProfile.isApproved()) {
            return false;
        }
        return servicePackage == null || (servicePackage.isActive() && servicePackage.getService().isActive());
    }
}
