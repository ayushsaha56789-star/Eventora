package com.eventora.stats;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in vendor's earnings page. Vendors only (see SecurityConfig). */
@RestController
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Vendor studio")
public class VendorStatsController {

    private final VendorStatsService statsService;

    @GetMapping("/api/vendors/me/stats")
    @Operation(summary = "My earnings and numbers for a year (default: this year, India time). Worked out on the server")
    public ApiResponse<VendorStatsDto> stats(AuthUser user, @RequestParam(required = false) Integer year) {
        return ApiResponse.ok(statsService.forYear(user.id(), year));
    }
}
