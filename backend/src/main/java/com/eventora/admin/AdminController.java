package com.eventora.admin;

import com.eventora.catalog.EventCategoryRepository;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.common.api.ApiResponse;
import com.eventora.user.Role;
import com.eventora.user.UserRepository;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VerificationStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.EnumMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Admin overview. Phase 1 only has platform counts; moderation tools arrive in Phase 7. */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminController {

    private final UserRepository users;
    private final VendorProfileRepository vendorProfiles;
    private final EventCategoryRepository eventCategories;
    private final VendorCategoryRepository vendorCategories;

    @GetMapping("/stats")
    @Transactional(readOnly = true)
    @Operation(summary = "Platform counts: users by role, vendors by verification status, catalogue size")
    public ApiResponse<AdminStatsDto> stats() {
        Map<Role, Long> byRole = new EnumMap<>(Role.class);
        for (Role role : Role.values()) {
            byRole.put(role, users.countByRole(role));
        }
        Map<VerificationStatus, Long> byStatus = new EnumMap<>(VerificationStatus.class);
        for (VerificationStatus status : VerificationStatus.values()) {
            byStatus.put(status, vendorProfiles.countByVerificationStatus(status));
        }
        return ApiResponse.ok(new AdminStatsDto(users.count(), byRole, byStatus, eventCategories.countByActiveTrue(),
                vendorCategories.countByActiveTrue(), users.countByDemoTrue()));
    }

    public record AdminStatsDto(long totalUsers, Map<Role, Long> usersByRole,
                                Map<VerificationStatus, Long> vendorsByStatus, long eventCategories,
                                long vendorCategories, long demoUsers) {}
}
