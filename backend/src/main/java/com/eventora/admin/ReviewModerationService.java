package com.eventora.admin;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.review.ReviewService;
import com.eventora.review.ReviewStatus;
import com.eventora.user.UserService;
import com.eventora.vendor.StudioAccess;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Review moderation (Phase 7). A customer or vendor reports a review they can see; it turns
 * FLAGGED and stays shown. An admin keeps it (PUBLISHED) or hides it (HIDDEN, with a note). Either
 * answer resolves its open reports, works out the vendor's rating again and is logged.
 */
@Service
public class ReviewModerationService {

    private static final String SELECT = """
            SELECT r.id, vp.business_name AS vendor_name, vp.slug AS vendor_slug, cu.full_name AS customer_name,
                   b.booking_ref, b.status AS booking_status, r.rating, r.title, r.body, r.reply_body, r.status,
                   r.created_at, r.is_demo,
                   (SELECT count(*) FROM review_reports rr
                     WHERE rr.review_id = r.id AND rr.resolved_at IS NULL) AS report_count,
                   (SELECT rr.reason FROM review_reports rr
                     WHERE rr.review_id = r.id AND rr.resolved_at IS NULL
                     ORDER BY rr.created_at DESC, rr.id DESC LIMIT 1) AS last_report_reason""";
    private static final String FROM = """
            FROM reviews r
            JOIN vendor_profiles vp ON vp.id = r.vendor_profile_id
            JOIN users cu ON cu.id = r.customer_id
            JOIN bookings b ON b.id = r.booking_id""";
    /** Reported reviews first, then newest first. */
    private static final String ORDER = "CASE r.status WHEN 'FLAGGED' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC";

    private final JdbcClient jdbc;
    private final StudioAccess studio;
    private final ReviewService reviews;
    private final UserService users;
    private final ActivityLogService activity;
    private final Clock clock;

    public ReviewModerationService(JdbcClient jdbc, StudioAccess studio, ReviewService reviews, UserService users,
                                   ActivityLogService activity, Clock clock) {
        this.jdbc = jdbc;
        this.studio = studio;
        this.reviews = reviews;
        this.users = users;
        this.activity = activity;
        this.clock = clock;
    }

    /**
     * A review as admins see it. {@code reportCount} and {@code lastReportReason} cover the reports
     * no admin has answered yet; {@code verified} is true when the booking was completed.
     */
    public record AdminReviewDto(Long id, String vendorName, String vendorSlug, String customerName,
                                 String bookingRef, int rating, String title, String body, boolean verified,
                                 String vendorReply, ReviewStatus status, int reportCount, String lastReportReason,
                                 Instant createdAt, boolean demo) {}

    /** What a report answers: the review and its status now. */
    public record ReviewReportDto(Long reviewId, ReviewStatus status) {}

    // ---- Reporting, by customers and vendors ----

    /**
     * Reports a review that is shown: once a person and a review, never one's own. A PUBLISHED review
     * turns FLAGGED; it stays shown and still counts towards the rating until an admin answers.
     */
    @Transactional
    public ReviewReportDto report(AuthUser user, Long reviewId, String rawReason) {
        users.requireActive(user.id());
        String reason = AdminInputs.note("reason", rawReason, true);
        Map<String, Object> review = jdbc.sql("SELECT customer_id, status FROM reviews WHERE id = :id FOR UPDATE")
                .param("id", reviewId)
                .query((rs, n) -> Map.<String, Object>of("customer", rs.getLong("customer_id"),
                        "status", ReviewStatus.valueOf(rs.getString("status"))))
                .optional()
                .filter(r -> r.get("status") != ReviewStatus.HIDDEN)
                .orElseThrow(() -> ApiException.notFound("Review"));
        if (user.id().equals(review.get("customer"))) {
            throw ApiException.conflict("CANNOT_REPORT_OWN_REVIEW", "You can't report your own review.");
        }
        boolean already = jdbc.sql("SELECT EXISTS (SELECT 1 FROM review_reports WHERE review_id = :id AND reporter_id = :user)")
                .param("id", reviewId).param("user", user.id()).query(Boolean.class).single();
        if (already) {
            throw ApiException.conflict("ALREADY_REPORTED", "You have already reported this review. An admin will look at it.");
        }
        Timestamp now = Timestamp.from(clock.instant());
        jdbc.sql("INSERT INTO review_reports (review_id, reporter_id, reason, created_at) VALUES (:id, :user, :reason, :now)")
                .param("id", reviewId).param("user", user.id()).param("reason", reason).param("now", now)
                .update();
        ReviewStatus status = (ReviewStatus) review.get("status");
        if (status == ReviewStatus.PUBLISHED) {
            jdbc.sql("UPDATE reviews SET status = 'FLAGGED', updated_at = :now WHERE id = :id")
                    .param("now", now).param("id", reviewId).update();
            status = ReviewStatus.FLAGGED;
        }
        return new ReviewReportDto(reviewId, status);
    }

    // ---- Admins ----

    /**
     * Every review, reported ones first. {@code q} matches the title or text, the business name,
     * the customer's name or email, or the booking reference.
     */
    @Transactional(readOnly = true)
    public PageResponse<AdminReviewDto> list(String q, ReviewStatus status, int page, int size) {
        SqlFilter filter = new SqlFilter()
                .when(status, "r.status = :status", "status")
                .when(AdminInputs.likePattern(q), """
                        (lower(coalesce(r.title, '')) LIKE :q OR lower(r.body) LIKE :q OR lower(vp.business_name) LIKE :q
                         OR lower(cu.full_name) LIKE :q OR cu.email LIKE :q OR lower(b.booking_ref) LIKE :q)""", "q");
        return filter.page(jdbc, SELECT, FROM, ORDER, page, size, ReviewModerationService::row);
    }

    /**
     * Keeps or publishes a review ({@code PUBLISHED}) or hides it ({@code HIDDEN}, note required).
     * Resolves its open reports, works out the vendor's rating again and logs the change. Setting the
     * status it already has is refused (INVALID_REVIEW_STATUS).
     */
    @Transactional
    public AdminReviewDto setStatus(AuthUser admin, Long reviewId, ReviewStatus to, String rawNote) {
        if (to != ReviewStatus.PUBLISHED && to != ReviewStatus.HIDDEN) {
            throw ApiException.invalidFields(Map.of("status", "Choose HIDDEN or PUBLISHED."));
        }
        String note = AdminInputs.note("note", rawNote, to == ReviewStatus.HIDDEN);
        Long vendorId = jdbc.sql("SELECT vendor_profile_id FROM reviews WHERE id = :id").param("id", reviewId)
                .query(Long.class).optional().orElseThrow(() -> ApiException.notFound("Review"));
        // The vendor first, as every change to the vendor's rating does, then the review itself.
        studio.lock(vendorId);
        ReviewStatus from = jdbc.sql("SELECT status FROM reviews WHERE id = :id FOR UPDATE").param("id", reviewId)
                .query((rs, n) -> ReviewStatus.valueOf(rs.getString("status")))
                .optional().orElseThrow(() -> ApiException.notFound("Review"));
        if (from == to) {
            throw ApiException.conflict("INVALID_REVIEW_STATUS", to == ReviewStatus.HIDDEN
                    ? "This review is already hidden." : "This review is already published.");
        }
        Timestamp now = Timestamp.from(clock.instant());
        jdbc.sql("UPDATE reviews SET status = :status, updated_at = :now WHERE id = :id")
                .param("status", to.name()).param("now", now).param("id", reviewId).update();
        int resolved = jdbc.sql("""
                        UPDATE review_reports SET resolved_at = :now, resolved_by_id = :admin
                        WHERE review_id = :id AND resolved_at IS NULL""")
                .param("now", now).param("admin", admin.id()).param("id", reviewId).update();
        reviews.refreshRating(vendorId);

        AdminReviewDto result = one(reviewId);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("from", from.name());
        details.put("to", to.name());
        details.put("note", note);
        details.put("reportsResolved", resolved);
        activity.record(admin, to == ReviewStatus.HIDDEN ? ActivityAction.REVIEW_HIDDEN : ActivityAction.REVIEW_PUBLISHED,
                ActivityTarget.REVIEW, reviewId, "Review of " + result.vendorName() + " by " + result.customerName(),
                details);
        return result;
    }

    private AdminReviewDto one(Long reviewId) {
        return jdbc.sql(SELECT + " " + FROM + " WHERE r.id = :id").param("id", reviewId)
                .query(ReviewModerationService::row).single();
    }

    private static AdminReviewDto row(ResultSet rs, int n) throws SQLException {
        return new AdminReviewDto(rs.getLong("id"), rs.getString("vendor_name"), rs.getString("vendor_slug"),
                rs.getString("customer_name"), rs.getString("booking_ref"), rs.getInt("rating"), rs.getString("title"),
                rs.getString("body"), "COMPLETED".equals(rs.getString("booking_status")), rs.getString("reply_body"),
                ReviewStatus.valueOf(rs.getString("status")), rs.getInt("report_count"),
                rs.getString("last_report_reason"), SqlFilter.instant(rs, "created_at"), rs.getBoolean("is_demo"));
    }
}
