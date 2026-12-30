package com.eventora.booking;

import static com.eventora.booking.BookingStatus.ACCEPTED;
import static com.eventora.booking.BookingStatus.CONFIRMED;
import static com.eventora.booking.BookingStatus.QUOTATION_SENT;
import static com.eventora.booking.BookingStatus.REQUESTED;

import com.eventora.quotation.Quotation;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.Set;

/**
 * Who may do what, and when. The same rules fill the {@code actions} list in booking responses and
 * are enforced by the services, so the buttons the app shows match what the API accepts.
 *
 * <p>Vendor: send a quotation (requested or quotation sent), accept a package request with a known
 * price (requested), reject (requested or quotation sent), confirm (accepted), complete (confirmed,
 * once it has started), cancel (accepted or confirmed), refund a confirmed payment. Confirming,
 * accepting and quoting need an approved vendor profile.
 *
 * <p>Customer: cancel (any open status), accept the waiting quotation while it is valid, decline it,
 * review the booking once it is completed (once).
 *
 * <p>Both: record a payment while accepted, confirmed or completed with an amount still due; message.
 */
final class BookingRules {

    private BookingRules() {
    }

    static Set<BookingAction> actionsFor(Booking b, Party party, Quotation waitingQuotation, boolean reviewed,
                                         LocalDate today, Instant now) {
        EnumSet<BookingAction> actions = EnumSet.of(BookingAction.MESSAGE);
        BookingStatus status = b.getStatus();
        boolean approved = b.getVendorProfile().isApproved();
        BigDecimal due = b.balanceDue();
        boolean payable = BookingStatus.PAYABLE.contains(status) && b.getAgreedAmount() != null
                && b.getAgreedAmount().signum() > 0 && due != null && due.signum() > 0;
        if (party == Party.VENDOR) {
            if ((status == REQUESTED || status == QUOTATION_SENT) && approved) {
                actions.add(BookingAction.SEND_QUOTATION);
            }
            if (status == REQUESTED && approved && b.getEstimatedAmount() != null) {
                actions.add(BookingAction.ACCEPT);
            }
            if (status == REQUESTED || status == QUOTATION_SENT) {
                actions.add(BookingAction.REJECT);
            }
            if (status == ACCEPTED && approved) {
                actions.add(BookingAction.CONFIRM);
            }
            if (status == CONFIRMED && !now.isBefore(b.getStartAt())) {
                actions.add(BookingAction.COMPLETE);
            }
            if (status == ACCEPTED || status == CONFIRMED) {
                actions.add(BookingAction.CANCEL);
            }
            if (b.getAmountPaid().compareTo(b.getAmountRefunded()) > 0) {
                actions.add(BookingAction.REFUND);
            }
        } else {
            if (status.isOpen()) {
                actions.add(BookingAction.CANCEL);
            }
            if (status == QUOTATION_SENT && waitingQuotation != null) {
                if (waitingQuotation.isOpen(today)) {
                    actions.add(BookingAction.ACCEPT_QUOTATION);
                }
                actions.add(BookingAction.DECLINE_QUOTATION);
            }
            if (status == BookingStatus.COMPLETED && !reviewed) {
                actions.add(BookingAction.REVIEW);
            }
        }
        if (payable) {
            actions.add(BookingAction.RECORD_PAYMENT);
        }
        return actions;
    }
}
