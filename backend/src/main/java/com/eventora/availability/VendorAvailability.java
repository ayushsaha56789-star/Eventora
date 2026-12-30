package com.eventora.availability;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A whole day a vendor has blocked. No booking request can be sent for it and no booking on it can
 * be confirmed. Vendors manage these from their dashboard in Phase 5; Phase 3 only reads them.
 */
@Getter
@Entity
@Table(name = "vendor_availability")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VendorAvailability extends BaseEntity {

    @Column(name = "vendor_profile_id", nullable = false)
    private Long vendorProfileId;

    @Column(nullable = false)
    private LocalDate day;

    /** Only BLOCKED for now (a CHECK constraint keeps it that way). */
    @Column(nullable = false, length = 20)
    private String status = "BLOCKED";

    /** The vendor's own note. Never shown publicly. */
    @Column(length = 200)
    private String note;

    public VendorAvailability(Long vendorProfileId, LocalDate day, String note) {
        this.vendorProfileId = vendorProfileId;
        this.day = day;
        this.note = note;
    }

    /** Blocking a day that is already blocked just changes its note. */
    public void setNote(String note) {
        this.note = note;
    }
}
