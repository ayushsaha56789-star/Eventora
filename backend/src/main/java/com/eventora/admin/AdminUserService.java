package com.eventora.admin;

import com.eventora.auth.AuthUser;
import com.eventora.auth.RefreshTokenService;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.user.Role;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.user.UserStatus;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Every account, and suspending or reactivating one. A suspended account can't sign in or refresh
 * its session; its sign-ins are ended at once, so it is signed out when its current access token
 * expires (at most 15 minutes).
 */
@Service
public class AdminUserService {

    private static final String SELECT = """
            SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.preferred_language,
                   COALESCE(vp.city, cp.city) AS city, vp.id AS vendor_profile_id, vp.business_name,
                   CASE WHEN u.role = 'VENDOR' THEN (SELECT count(*) FROM bookings b WHERE b.vendor_profile_id = vp.id)
                        WHEN u.role = 'CUSTOMER' THEN (SELECT count(*) FROM bookings b WHERE b.customer_id = u.id)
                        ELSE 0 END AS booking_count,
                   u.last_login_at, u.created_at, u.is_demo""";
    private static final String FROM = """
            FROM users u
            LEFT JOIN customer_profiles cp ON cp.user_id = u.id
            LEFT JOIN vendor_profiles vp ON vp.user_id = u.id""";

    private final JdbcClient jdbc;
    private final UserRepository users;
    private final RefreshTokenService refreshTokens;
    private final ActivityLogService activity;

    public AdminUserService(JdbcClient jdbc, UserRepository users, RefreshTokenService refreshTokens,
                            ActivityLogService activity) {
        this.jdbc = jdbc;
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.activity = activity;
    }

    public record AdminUserDto(Long id, String email, String fullName, String phone, Role role, UserStatus status,
                               String preferredLanguage, String city, Long vendorProfileId, String businessName,
                               long bookingCount, Instant lastLoginAt, Instant createdAt, boolean demo) {}

    /** Newest accounts first. {@code q} matches the name, email, phone or business name. */
    @Transactional(readOnly = true)
    public PageResponse<AdminUserDto> list(String q, Role role, UserStatus status, int page, int size) {
        SqlFilter filter = new SqlFilter()
                .when(role, "u.role = :role", "role")
                .when(status, "u.status = :status", "status")
                .when(AdminInputs.likePattern(q), """
                        (lower(u.full_name) LIKE :q OR u.email LIKE :q OR lower(coalesce(u.phone, '')) LIKE :q
                         OR lower(coalesce(vp.business_name, '')) LIKE :q)""", "q");
        return filter.page(jdbc, SELECT, FROM, "u.created_at DESC, u.id DESC", page, size, AdminUserService::row);
    }

    /**
     * Suspends (a reason is required) or reactivates an account. Setting the status it already has
     * changes nothing and isn't logged. Admins can't change their own account.
     */
    @Transactional
    public AdminUserDto setStatus(AuthUser admin, Long id, UserStatus status, String rawReason) {
        if (status == null) {
            throw ApiException.invalidFields(Map.of("status", "Choose ACTIVE or SUSPENDED."));
        }
        String reason = AdminInputs.note("reason", rawReason, status == UserStatus.SUSPENDED);
        User user = users.findById(id).orElseThrow(() -> ApiException.notFound("User"));
        if (user.getId().equals(admin.id())) {
            throw ApiException.conflict("CANNOT_CHANGE_SELF", "You can't change your own account.");
        }
        if (user.getStatus() != status) {
            UserStatus from = user.getStatus();
            user.setStatus(status);
            users.saveAndFlush(user);
            if (status == UserStatus.SUSPENDED) {
                refreshTokens.revokeAll(user.getId());
            }
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("from", from.name());
            details.put("to", status.name());
            details.put("reason", reason);
            activity.record(admin, status == UserStatus.SUSPENDED ? ActivityAction.USER_SUSPENDED
                    : ActivityAction.USER_REACTIVATED, ActivityTarget.USER, user.getId(), user.getEmail(), details);
        }
        return one(user.getId());
    }

    private AdminUserDto one(Long id) {
        return jdbc.sql(SELECT + " " + FROM + " WHERE u.id = :id").param("id", id)
                .query(AdminUserService::row).single();
    }

    private static AdminUserDto row(ResultSet rs, int n) throws SQLException {
        return new AdminUserDto(rs.getLong("id"), rs.getString("email"), rs.getString("full_name"),
                rs.getString("phone"), Role.valueOf(rs.getString("role")), UserStatus.valueOf(rs.getString("status")),
                rs.getString("preferred_language"), rs.getString("city"), SqlFilter.longOrNull(rs, "vendor_profile_id"),
                rs.getString("business_name"), rs.getLong("booking_count"), SqlFilter.instant(rs, "last_login_at"),
                SqlFilter.instant(rs, "created_at"), rs.getBoolean("is_demo"));
    }
}
