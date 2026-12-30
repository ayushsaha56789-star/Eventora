package com.eventora.complaint;

import com.eventora.admin.ActivityAction;
import com.eventora.admin.ActivityLogService;
import com.eventora.admin.ActivityTarget;
import com.eventora.admin.AdminInputs;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.common.validation.PlainText;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationType;
import com.eventora.setting.PlatformSettings;
import com.eventora.user.Role;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Complaints: customers and vendors raise them (a few open at a time, set by the
 * {@code complaints.maxOpen} setting) and admins take, resolve, close or reopen them.
 */
@Service
public class ComplaintService {

    public static final int SUBJECT_MAX = 120;
    public static final int DESCRIPTION_MIN = 10;
    public static final int DESCRIPTION_MAX = 2000;

    private static final String MINE_SELECT = """
            SELECT c.id, c.subject, c.description, c.status, c.booking_id, b.booking_ref,
                   CASE WHEN b.id IS NULL THEN NULL
                        WHEN b.customer_id = c.raised_by_id THEN vp.business_name
                        ELSE cu.full_name END AS other_party_name,
                   c.resolution, c.created_at, c.updated_at""";
    private static final String ADMIN_SELECT = """
            SELECT c.id, c.subject, c.description, c.status, c.booking_id, b.booking_ref,
                   r.id AS raised_by_id, r.full_name AS raised_by_name, r.email AS raised_by_email,
                   r.role AS raised_by_role, vp.business_name AS vendor_name, vp.slug AS vendor_slug,
                   a.id AS admin_id, a.full_name AS admin_name, c.resolution, c.created_at, c.updated_at""";
    private static final String FROM = """
            FROM complaints c
            JOIN users r ON r.id = c.raised_by_id
            LEFT JOIN users a ON a.id = c.assigned_admin_id
            LEFT JOIN bookings b ON b.id = c.booking_id
            LEFT JOIN vendor_profiles vp ON vp.id = b.vendor_profile_id
            LEFT JOIN users cu ON cu.id = b.customer_id""";
    /** Waiting complaints first, then newest first. */
    private static final String ADMIN_ORDER = "CASE c.status WHEN 'OPEN' THEN 0 WHEN 'IN_REVIEW' THEN 1 ELSE 2 END, "
            + "c.created_at DESC, c.id DESC";

    private final ComplaintRepository complaints;
    private final UserRepository users;
    private final JdbcClient jdbc;
    private final PlatformSettings settings;
    private final ActivityLogService activity;
    private final NotificationService notifications;

    public ComplaintService(ComplaintRepository complaints, UserRepository users, JdbcClient jdbc,
                            PlatformSettings settings, ActivityLogService activity,
                            NotificationService notifications) {
        this.complaints = complaints;
        this.users = users;
        this.jdbc = jdbc;
        this.settings = settings;
        this.activity = activity;
        this.notifications = notifications;
    }

    public record RaiseComplaintRequest(Long bookingId, String subject, String description) {}

    public record MyComplaintDto(Long id, String subject, String description, ComplaintStatus status, Long bookingId,
                                 String bookingRef, String otherPartyName, String resolution, Instant createdAt,
                                 Instant updatedAt) {}

    public record PersonRef(Long id, String fullName, String email, Role role) {}

    public record AdminRef(Long id, String fullName) {}

    public record AdminComplaintDto(Long id, String subject, String description, ComplaintStatus status,
                                    PersonRef raisedBy, Long bookingId, String bookingRef, String vendorName,
                                    String vendorSlug, AdminRef assignedAdmin, String resolution, Instant createdAt,
                                    Instant updatedAt, List<ComplaintAction> actions) {}

    // ---- Customers and vendors ----

    /**
     * Raises a complaint. The booking, when given, must be one of the caller's own (404 otherwise).
     * Refused with COMPLAINT_LIMIT while the caller already has the most open ones allowed.
     */
    @Transactional
    public MyComplaintDto raise(AuthUser user, RaiseComplaintRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        String subject = request.subject() == null ? "" : request.subject().strip();
        String description = request.description() == null ? "" : request.description().strip();
        if (subject.isEmpty() || subject.length() > SUBJECT_MAX) {
            errors.put("subject", "Write a subject of at most 120 characters.");
        } else if (!PlainText.Validator.isPlain(subject, false)) {
            errors.put("subject", PlainText.MESSAGE);
        }
        if (description.length() < DESCRIPTION_MIN || description.length() > DESCRIPTION_MAX) {
            errors.put("description", "Describe the problem in 10 to 2000 characters.");
        } else if (!PlainText.Validator.isPlain(description, true)) {
            errors.put("description", PlainText.MESSAGE);
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        if (request.bookingId() != null && !isParty(user.id(), request.bookingId())) {
            throw ApiException.notFound("Booking");
        }
        // Locks the account row so two complaints sent at once can't both pass the limit.
        jdbc.sql("SELECT id FROM users WHERE id = :id FOR UPDATE").param("id", user.id()).query(Long.class).single();
        int limit = settings.maxOpenComplaints();
        long open = jdbc.sql("SELECT count(*) FROM complaints WHERE raised_by_id = :id AND status IN ('OPEN', 'IN_REVIEW')")
                .param("id", user.id()).query(Long.class).single();
        if (open >= limit) {
            throw ApiException.conflict("COMPLAINT_LIMIT", "You already have " + open
                    + " open complaints. Wait for an answer to one before raising another.");
        }
        Complaint complaint = complaints.saveAndFlush(new Complaint(users.getReferenceById(user.id()),
                request.bookingId(), subject, description));
        return mine(user.id(), complaint.getId());
    }

    /** The caller's own complaints, newest first. */
    @Transactional(readOnly = true)
    public PageResponse<MyComplaintDto> mine(AuthUser user, int page, int size) {
        long total = jdbc.sql("SELECT count(*) FROM complaints WHERE raised_by_id = :id").param("id", user.id())
                .query(Long.class).single();
        List<MyComplaintDto> items = jdbc.sql(MINE_SELECT + " " + FROM
                        + " WHERE c.raised_by_id = :id ORDER BY c.created_at DESC, c.id DESC LIMIT :limit OFFSET :offset")
                .param("id", user.id()).param("limit", size).param("offset", (long) page * size)
                .query(ComplaintService::myRow).list();
        return new PageResponse<>(items, page, size, total, (int) ((total + size - 1) / size));
    }

    private MyComplaintDto mine(Long userId, Long id) {
        return jdbc.sql(MINE_SELECT + " " + FROM + " WHERE c.id = :id AND c.raised_by_id = :user")
                .param("id", id).param("user", userId).query(ComplaintService::myRow).single();
    }

    private boolean isParty(Long userId, Long bookingId) {
        return jdbc.sql("""
                        SELECT EXISTS (SELECT 1 FROM bookings b JOIN vendor_profiles vp ON vp.id = b.vendor_profile_id
                                       WHERE b.id = :booking AND (b.customer_id = :user OR vp.user_id = :user))""")
                .param("booking", bookingId).param("user", userId).query(Boolean.class).single();
    }

    // ---- Admins ----

    /** {@code q} matches the subject, description, or the name or email of who raised it. */
    @Transactional(readOnly = true)
    public PageResponse<AdminComplaintDto> list(AuthUser admin, String q, ComplaintStatus status, int page, int size) {
        List<String> clauses = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();
        if (status != null) {
            clauses.add("c.status = :status");
            params.put("status", status.name());
        }
        String pattern = AdminInputs.likePattern(q);
        if (pattern != null) {
            clauses.add("""
                    (lower(c.subject) LIKE :q OR lower(c.description) LIKE :q OR lower(r.full_name) LIKE :q
                     OR r.email LIKE :q)""");
            params.put("q", pattern);
        }
        String where = clauses.isEmpty() ? "" : " WHERE " + String.join(" AND ", clauses);
        long total = jdbc.sql("SELECT count(*) " + FROM + where).params(params).query(Long.class).single();
        List<AdminComplaintDto> items = jdbc.sql(ADMIN_SELECT + " " + FROM + where + " ORDER BY " + ADMIN_ORDER
                        + " LIMIT :limit OFFSET :offset")
                .params(params).param("limit", size).param("offset", (long) page * size)
                .query((rs, n) -> adminRow(rs, admin.id())).list();
        return new PageResponse<>(items, page, size, total, (int) ((total + size - 1) / size));
    }

    /**
     * Takes, resolves, closes or reopens a complaint, logs it and, on resolving or closing, tells
     * who raised it. An action the complaint's state doesn't allow is refused (INVALID_COMPLAINT_TRANSITION).
     */
    @Transactional
    public AdminComplaintDto act(AuthUser admin, Long id, ComplaintAction action, String rawNote) {
        if (action == null) {
            throw ApiException.invalidFields(Map.of("action", "Choose TAKE, RESOLVE, CLOSE or REOPEN."));
        }
        String note = AdminInputs.note("note", rawNote, action == ComplaintAction.RESOLVE);
        Complaint complaint = complaints.findById(id).orElseThrow(() -> ApiException.notFound("Complaint"));
        ComplaintStatus from = complaint.getStatus();
        Long assignee = complaint.getAssignedAdmin() == null ? null : complaint.getAssignedAdmin().getId();
        if (!ComplaintAction.allowed(from, assignee, admin.id()).contains(action)) {
            throw ApiException.conflict("INVALID_COMPLAINT_TRANSITION", "This complaint is "
                    + from.name().toLowerCase().replace('_', ' ') + ", so it can't be " + pastTense(action) + ".");
        }
        User by = users.getReferenceById(admin.id());
        ActivityAction logged = switch (action) {
            case TAKE -> {
                complaint.take(by);
                yield ActivityAction.COMPLAINT_TAKEN;
            }
            case RESOLVE -> {
                complaint.resolve(by, note);
                yield ActivityAction.COMPLAINT_RESOLVED;
            }
            case CLOSE -> {
                complaint.close(by, note);
                yield ActivityAction.COMPLAINT_CLOSED;
            }
            case REOPEN -> {
                complaint.reopen();
                yield ActivityAction.COMPLAINT_REOPENED;
            }
        };
        complaints.saveAndFlush(complaint);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("from", from.name());
        details.put("to", complaint.getStatus().name());
        details.put("note", note);
        activity.record(admin, logged, ActivityTarget.COMPLAINT, complaint.getId(), complaint.getSubject(), details);

        if (action == ComplaintAction.RESOLVE || action == ComplaintAction.CLOSE) {
            User raiser = complaint.getRaisedBy();
            NotificationMessage message = action == ComplaintAction.RESOLVE
                    ? NotificationMessage.of("complaint.resolved").text("subject", complaint.getSubject())
                            .text("resolution", note)
                    : note == null
                            ? NotificationMessage.of("complaint.closed").text("subject", complaint.getSubject())
                            : NotificationMessage.of("complaint.closedWithNote").text("subject", complaint.getSubject())
                                    .text("note", note);
            String link = raiser.getRole() == Role.VENDOR ? "/vendor/complaints" : "/app/complaints";
            notifications.send(raiser.getId(), NotificationType.COMPLAINT_UPDATED, message, link, null);
        }
        return jdbc.sql(ADMIN_SELECT + " " + FROM + " WHERE c.id = :id").param("id", id)
                .query((rs, n) -> adminRow(rs, admin.id())).single();
    }

    private static String pastTense(ComplaintAction action) {
        return switch (action) {
            case TAKE -> "taken";
            case RESOLVE -> "resolved";
            case CLOSE -> "closed";
            case REOPEN -> "reopened";
        };
    }

    private static MyComplaintDto myRow(ResultSet rs, int n) throws SQLException {
        return new MyComplaintDto(rs.getLong("id"), rs.getString("subject"), rs.getString("description"),
                ComplaintStatus.valueOf(rs.getString("status")), longOrNull(rs, "booking_id"),
                rs.getString("booking_ref"), rs.getString("other_party_name"), rs.getString("resolution"),
                instant(rs, "created_at"), instant(rs, "updated_at"));
    }

    private static AdminComplaintDto adminRow(ResultSet rs, Long adminId) throws SQLException {
        ComplaintStatus status = ComplaintStatus.valueOf(rs.getString("status"));
        Long assignee = longOrNull(rs, "admin_id");
        return new AdminComplaintDto(rs.getLong("id"), rs.getString("subject"), rs.getString("description"), status,
                new PersonRef(rs.getLong("raised_by_id"), rs.getString("raised_by_name"),
                        rs.getString("raised_by_email"), Role.valueOf(rs.getString("raised_by_role"))),
                longOrNull(rs, "booking_id"), rs.getString("booking_ref"), rs.getString("vendor_name"),
                rs.getString("vendor_slug"), assignee == null ? null : new AdminRef(assignee, rs.getString("admin_name")),
                rs.getString("resolution"), instant(rs, "created_at"), instant(rs, "updated_at"),
                ComplaintAction.allowed(status, assignee, adminId));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    private static Long longOrNull(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : value;
    }
}
