package com.eventora.admin;

import com.eventora.vendor.VerificationStatus;
import java.util.List;

/**
 * What an admin can do to a vendor's verification. A pending vendor is approved or rejected, a
 * rejected one can still be approved, an approved one suspended, and a suspended one reinstated.
 */
public enum VendorAction {
    APPROVE(VerificationStatus.APPROVED, ActivityAction.VENDOR_APPROVED, "vendor.approved", false),
    REJECT(VerificationStatus.REJECTED, ActivityAction.VENDOR_REJECTED, "vendor.rejected", true),
    SUSPEND(VerificationStatus.SUSPENDED, ActivityAction.VENDOR_SUSPENDED, "vendor.suspended", true),
    REINSTATE(VerificationStatus.APPROVED, ActivityAction.VENDOR_REINSTATED, "vendor.reinstated", false);

    private final VerificationStatus result;
    private final ActivityAction logged;
    private final String message;
    private final boolean needsReason;

    VendorAction(VerificationStatus result, ActivityAction logged, String message, boolean needsReason) {
        this.result = result;
        this.logged = logged;
        this.message = message;
        this.needsReason = needsReason;
    }

    public VerificationStatus result() {
        return result;
    }

    ActivityAction logged() {
        return logged;
    }

    /** The notification text the vendor gets. */
    String message() {
        return message;
    }

    public boolean needsReason() {
        return needsReason;
    }

    /** The actions allowed for a vendor with this status. */
    public static List<VendorAction> allowedFor(VerificationStatus status) {
        return switch (status) {
            case PENDING -> List.of(APPROVE, REJECT);
            case REJECTED -> List.of(APPROVE);
            case APPROVED -> List.of(SUSPEND);
            case SUSPENDED -> List.of(REINSTATE);
        };
    }

    /** Every action the activity log records for vendors. */
    static List<ActivityAction> loggedActions() {
        return List.of(ActivityAction.VENDOR_APPROVED, ActivityAction.VENDOR_REJECTED, ActivityAction.VENDOR_SUSPENDED,
                ActivityAction.VENDOR_REINSTATED);
    }
}
