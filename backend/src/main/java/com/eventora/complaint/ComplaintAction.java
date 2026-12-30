package com.eventora.complaint;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * What an admin can do to a complaint. TAKE assigns it to the caller (also from another admin);
 * RESOLVE needs a note, which becomes the resolution; CLOSE takes an optional note; REOPEN clears
 * the assignment and the resolution.
 */
public enum ComplaintAction {
    TAKE,
    RESOLVE,
    CLOSE,
    REOPEN;

    /** The actions this admin may take on a complaint with this status and assignee. */
    public static List<ComplaintAction> allowed(ComplaintStatus status, Long assignedAdminId, Long adminId) {
        List<ComplaintAction> actions = new ArrayList<>();
        switch (status) {
            case OPEN -> {
                actions.add(TAKE);
                actions.add(CLOSE);
            }
            case IN_REVIEW -> {
                if (!Objects.equals(assignedAdminId, adminId)) {
                    actions.add(TAKE);
                }
                actions.add(RESOLVE);
                actions.add(CLOSE);
            }
            case RESOLVED, CLOSED -> actions.add(REOPEN);
        }
        return List.copyOf(actions);
    }
}
