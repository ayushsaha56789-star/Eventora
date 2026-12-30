package com.eventora.admin;

import com.eventora.booking.BookingStatus;
import com.eventora.common.api.PageResponse;
import com.eventora.payment.PaymentKind;
import com.eventora.payment.PaymentMethod;
import com.eventora.payment.PaymentRecordStatus;
import com.eventora.payment.PaymentStatus;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Every booking and payment record, read only. Amounts are what was recorded; no money moves here. */
@Service
public class AdminOversightService {

    private static final String BOOKING_SELECT = """
            SELECT b.id, b.booking_ref, b.status, b.payment_status, cu.full_name AS customer_name,
                   cu.email AS customer_email, vp.business_name AS vendor_name, vp.slug AS vendor_slug,
                   e.title AS event_title, b.package_name, b.start_at, b.end_at, b.all_day, b.estimated_amount,
                   b.agreed_amount, b.amount_paid, b.created_at, b.is_demo""";
    private static final String BOOKING_FROM = """
            FROM bookings b
            JOIN users cu ON cu.id = b.customer_id
            JOIN vendor_profiles vp ON vp.id = b.vendor_profile_id
            JOIN events e ON e.id = b.event_id""";

    private static final String PAYMENT_SELECT = """
            SELECT p.id, p.booking_id, b.booking_ref, p.amount, p.kind, p.method, p.status, p.reference,
                   cu.full_name AS customer_name, vp.business_name AS vendor_name, p.paid_at, p.created_at,
                   p.is_demo""";
    private static final String PAYMENT_FROM = """
            FROM payments p
            JOIN bookings b ON b.id = p.booking_id
            JOIN users cu ON cu.id = b.customer_id
            JOIN vendor_profiles vp ON vp.id = b.vendor_profile_id""";

    private final JdbcClient jdbc;

    public AdminOversightService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public record AdminBookingRow(Long id, String bookingRef, BookingStatus status, PaymentStatus paymentStatus,
                                  String customerName, String customerEmail, String vendorName, String vendorSlug,
                                  String eventTitle, String packageName, Instant startAt, Instant endAt,
                                  boolean allDay, BigDecimal estimatedAmount, BigDecimal agreedAmount,
                                  BigDecimal amountPaid, Instant createdAt, boolean demo) {}

    public record AdminPaymentRow(Long id, Long bookingId, String bookingRef, BigDecimal amount, PaymentKind kind,
                                  PaymentMethod method, PaymentRecordStatus status, String reference,
                                  String customerName, String vendorName, Instant paidAt, Instant createdAt,
                                  boolean demo) {}

    /**
     * Sums over every record the filter matches, not only this page: payments confirmed (refunds
     * left out), refunds confirmed, and payments recorded but not yet confirmed by the vendor.
     */
    public record PaymentTotals(BigDecimal confirmed, BigDecimal refunded, BigDecimal awaitingConfirmation) {}

    /** The usual page envelope with the totals added. */
    public record AdminPaymentPage(List<AdminPaymentRow> items, int page, int size, long totalItems, int totalPages,
                                   PaymentTotals totals) {}

    /** Newest first. {@code q} matches the reference, customer name or email, business name or event title. */
    @Transactional(readOnly = true)
    public PageResponse<AdminBookingRow> bookings(String q, BookingStatus status, int page, int size) {
        SqlFilter filter = new SqlFilter()
                .when(status, "b.status = :status", "status")
                .when(AdminInputs.likePattern(q), """
                        (lower(b.booking_ref) LIKE :q OR lower(cu.full_name) LIKE :q OR cu.email LIKE :q
                         OR lower(vp.business_name) LIKE :q OR lower(e.title) LIKE :q)""", "q");
        return filter.page(jdbc, BOOKING_SELECT, BOOKING_FROM, "b.created_at DESC, b.id DESC", page, size,
                AdminOversightService::booking);
    }

    /** Newest first, with totals over everything the filter matches. */
    @Transactional(readOnly = true)
    public AdminPaymentPage payments(PaymentRecordStatus status, PaymentMethod method, int page, int size) {
        SqlFilter filter = new SqlFilter()
                .when(status, "p.status = :status", "status")
                .when(method, "p.method = :method", "method");
        PageResponse<AdminPaymentRow> rows = filter.page(jdbc, PAYMENT_SELECT, PAYMENT_FROM,
                "p.created_at DESC, p.id DESC", page, size, AdminOversightService::payment);
        PaymentTotals totals = jdbc.sql("""
                        SELECT COALESCE(sum(p.amount) FILTER (WHERE p.status = 'CONFIRMED' AND p.kind <> 'REFUND'), 0) AS confirmed,
                               COALESCE(sum(p.amount) FILTER (WHERE p.status = 'CONFIRMED' AND p.kind = 'REFUND'), 0) AS refunded,
                               COALESCE(sum(p.amount) FILTER (WHERE p.status = 'RECORDED' AND p.kind <> 'REFUND'), 0) AS awaiting
                        """ + PAYMENT_FROM + filter.where())
                .params(filter.params())
                .query((rs, n) -> new PaymentTotals(rs.getBigDecimal("confirmed"), rs.getBigDecimal("refunded"),
                        rs.getBigDecimal("awaiting")))
                .single();
        return new AdminPaymentPage(rows.items(), rows.page(), rows.size(), rows.totalItems(), rows.totalPages(), totals);
    }

    private static AdminBookingRow booking(ResultSet rs, int n) throws SQLException {
        return new AdminBookingRow(rs.getLong("id"), rs.getString("booking_ref"),
                BookingStatus.valueOf(rs.getString("status")), PaymentStatus.valueOf(rs.getString("payment_status")),
                rs.getString("customer_name"), rs.getString("customer_email"), rs.getString("vendor_name"),
                rs.getString("vendor_slug"), rs.getString("event_title"), rs.getString("package_name"),
                SqlFilter.instant(rs, "start_at"), SqlFilter.instant(rs, "end_at"), rs.getBoolean("all_day"),
                rs.getBigDecimal("estimated_amount"), rs.getBigDecimal("agreed_amount"),
                rs.getBigDecimal("amount_paid"), SqlFilter.instant(rs, "created_at"), rs.getBoolean("is_demo"));
    }

    private static AdminPaymentRow payment(ResultSet rs, int n) throws SQLException {
        return new AdminPaymentRow(rs.getLong("id"), rs.getLong("booking_id"), rs.getString("booking_ref"),
                rs.getBigDecimal("amount"), PaymentKind.valueOf(rs.getString("kind")),
                PaymentMethod.valueOf(rs.getString("method")), PaymentRecordStatus.valueOf(rs.getString("status")),
                rs.getString("reference"), rs.getString("customer_name"), rs.getString("vendor_name"),
                SqlFilter.instant(rs, "paid_at"), SqlFilter.instant(rs, "created_at"), rs.getBoolean("is_demo"));
    }
}
