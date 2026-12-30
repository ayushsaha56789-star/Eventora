package com.eventora.admin;

import com.eventora.admin.ActivityLogService.ActivityDto;
import com.eventora.auth.AuthUser;
import com.eventora.catalog.VendorCategory;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.notification.NotificationMessage;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationType;
import com.eventora.user.UserStatus;
import com.eventora.vendor.PriceUnit;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VendorServiceArea;
import com.eventora.vendor.VerificationStatus;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The vendor verification queue and the decisions on it. Only APPROVED vendors are shown to
 * customers, so rejecting or suspending one takes it out of search and its public page.
 */
@Service
public class AdminVendorService {

    private static final String SELECT = """
            SELECT vp.id, vp.user_id, vp.business_name, vp.slug, u.full_name AS owner_name, u.email,
                   COALESCE(vp.phone, u.phone) AS phone, vp.city, vc.code AS category_code,
                   vc.name AS category_name, vc.icon AS category_icon, vp.verification_status, vp.verified_at,
                   vp.created_at,
                   (SELECT count(*) FROM services s WHERE s.vendor_profile_id = vp.id) AS service_count,
                   (SELECT count(*) FROM service_packages sp JOIN services s ON s.id = sp.service_id
                     WHERE s.vendor_profile_id = vp.id) AS package_count,
                   u.status AS account_status, vp.is_demo""";
    private static final String FROM = """
            FROM vendor_profiles vp
            JOIN users u ON u.id = vp.user_id
            LEFT JOIN vendor_categories vc ON vc.id = vp.primary_category_id""";
    /** Pending vendors first (the queue), then newest first. */
    private static final String ORDER = "CASE WHEN vp.verification_status = 'PENDING' THEN 0 ELSE 1 END, "
            + "vp.created_at DESC, vp.id DESC";

    private final JdbcClient jdbc;
    private final VendorProfileRepository vendorProfiles;
    private final ActivityLogService activity;
    private final NotificationService notifications;
    private final Clock clock;

    public AdminVendorService(JdbcClient jdbc, VendorProfileRepository vendorProfiles, ActivityLogService activity,
                              NotificationService notifications, Clock clock) {
        this.jdbc = jdbc;
        this.vendorProfiles = vendorProfiles;
        this.activity = activity;
        this.notifications = notifications;
        this.clock = clock;
    }

    public record CategoryRef(String code, String name, String icon) {}

    public record AdminVendorRow(Long id, Long userId, String businessName, String slug, String ownerName,
                                 String email, String phone, String city, CategoryRef primaryCategory,
                                 VerificationStatus verificationStatus, Instant verifiedAt, Instant createdAt,
                                 long serviceCount, long packageCount, UserStatus accountStatus, boolean demo,
                                 List<VendorAction> actions) {}

    /** The row's fields and the rest of the profile, flat as the admin page reads them. */
    public record AdminVendorDetail(Long id, Long userId, String businessName, String slug, String ownerName,
                                    String email, String phone, String city, CategoryRef primaryCategory,
                                    VerificationStatus verificationStatus, Instant verifiedAt, Instant createdAt,
                                    long serviceCount, long packageCount, UserStatus accountStatus, boolean demo,
                                    List<VendorAction> actions, String tagline, String description, String address,
                                    String website, String instagram, Integer yearsInBusiness,
                                    BigDecimal startingPrice, PriceUnit startingPriceUnit, List<CategoryRef> categories,
                                    List<String> serviceAreas, String cancellationPolicy, BigDecimal ratingAvg,
                                    int reviewCount, boolean featured, Map<String, Long> bookingsByStatus,
                                    List<ActivityDto> history) {}

    /** {@code q} matches the business name, owner name, email or city. */
    @Transactional(readOnly = true)
    public PageResponse<AdminVendorRow> list(VerificationStatus status, String q, int page, int size) {
        SqlFilter filter = new SqlFilter()
                .when(status, "vp.verification_status = :status", "status")
                .when(AdminInputs.likePattern(q), """
                        (lower(vp.business_name) LIKE :q OR lower(u.full_name) LIKE :q OR u.email LIKE :q
                         OR lower(vp.city) LIKE :q)""", "q");
        return filter.page(jdbc, SELECT, FROM, ORDER, page, size, AdminVendorService::row);
    }

    @Transactional(readOnly = true)
    public AdminVendorDetail detail(Long id) {
        VendorProfile profile = vendorProfiles.findById(id).orElseThrow(() -> ApiException.notFound("Vendor"));
        AdminVendorRow row = jdbc.sql(SELECT + " " + FROM + " WHERE vp.id = :id").param("id", id)
                .query(AdminVendorService::row).single();
        Map<String, Long> byStatus = new LinkedHashMap<>();
        jdbc.sql("SELECT status, count(*) AS n FROM bookings WHERE vendor_profile_id = :id GROUP BY status ORDER BY status")
                .param("id", id)
                .query((rs, n) -> byStatus.put(rs.getString("status"), rs.getLong("n")))
                .list();
        List<CategoryRef> categories = profile.getCategories().stream()
                .sorted(Comparator.comparingInt(VendorCategory::getSortOrder).thenComparing(VendorCategory::getName))
                .map(c -> new CategoryRef(c.getCode(), c.getName(), c.getIcon()))
                .toList();
        List<String> areas = profile.getServiceAreas().stream().map(VendorServiceArea::getCity).toList();
        return new AdminVendorDetail(row.id(), row.userId(), row.businessName(), row.slug(), row.ownerName(),
                row.email(), row.phone(), row.city(), row.primaryCategory(), row.verificationStatus(),
                row.verifiedAt(), row.createdAt(), row.serviceCount(), row.packageCount(), row.accountStatus(),
                row.demo(), row.actions(), profile.getTagline(), profile.getDescription(), profile.getAddress(),
                profile.getWebsite(), profile.getInstagram(), profile.getYearsInBusiness(), profile.getStartingPrice(),
                profile.getStartingPriceUnit(), categories, areas, profile.getCancellationPolicy(),
                profile.getRatingAvg(), profile.getReviewCount(), profile.isFeatured(), byStatus,
                activity.history(ActivityTarget.VENDOR, id, VendorAction.loggedActions()));
    }

    /**
     * Applies a verification decision, logs it and tells the vendor. Reasons are required for
     * rejecting and suspending. A decision the vendor's status doesn't allow is refused
     * (INVALID_VERIFICATION_TRANSITION), so sending the same one twice changes nothing.
     */
    @Transactional
    public AdminVendorDetail decide(AuthUser admin, Long id, VendorAction action, String rawReason) {
        String reason = AdminInputs.note("reason", rawReason, action.needsReason());
        VendorProfile profile = vendorProfiles.findById(id).orElseThrow(() -> ApiException.notFound("Vendor"));
        VerificationStatus from = profile.getVerificationStatus();
        if (!VendorAction.allowedFor(from).contains(action)) {
            throw ApiException.conflict("INVALID_VERIFICATION_TRANSITION",
                    "This vendor is " + from.name().toLowerCase(Locale.ROOT) + ", so it can't be "
                            + pastTense(action) + ".");
        }
        profile.setVerificationStatus(action.result());
        if (action.result() == VerificationStatus.APPROVED && profile.getVerifiedAt() == null) {
            profile.setVerifiedAt(clock.instant());
        }
        vendorProfiles.saveAndFlush(profile);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("from", from.name());
        details.put("to", action.result().name());
        details.put("reason", reason);
        activity.record(admin, action.logged(), ActivityTarget.VENDOR, profile.getId(), profile.getBusinessName(),
                details);

        NotificationMessage message = NotificationMessage.of(action.message())
                .text("business", profile.getBusinessName());
        if (action.needsReason()) {
            message.text("reason", reason);
        }
        notifications.send(profile.getUser().getId(), NotificationType.VENDOR_STATUS_CHANGED, message, "/vendor", null);
        return detail(id);
    }

    private static String pastTense(VendorAction action) {
        return switch (action) {
            case APPROVE -> "approved";
            case REJECT -> "rejected";
            case SUSPEND -> "suspended";
            case REINSTATE -> "reinstated";
        };
    }

    private static AdminVendorRow row(ResultSet rs, int n) throws SQLException {
        String code = rs.getString("category_code");
        VerificationStatus status = VerificationStatus.valueOf(rs.getString("verification_status"));
        return new AdminVendorRow(rs.getLong("id"), rs.getLong("user_id"), rs.getString("business_name"),
                rs.getString("slug"), rs.getString("owner_name"), rs.getString("email"), rs.getString("phone"),
                rs.getString("city"),
                code == null ? null : new CategoryRef(code, rs.getString("category_name"), rs.getString("category_icon")),
                status, SqlFilter.instant(rs, "verified_at"), SqlFilter.instant(rs, "created_at"),
                rs.getLong("service_count"), rs.getLong("package_count"),
                UserStatus.valueOf(rs.getString("account_status")), rs.getBoolean("is_demo"),
                VendorAction.allowedFor(status));
    }
}
