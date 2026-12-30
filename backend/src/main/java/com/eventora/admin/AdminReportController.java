package com.eventora.admin;

import com.eventora.admin.AdminReportService.BookingsReport;
import com.eventora.admin.AdminReportService.CategoriesReport;
import com.eventora.admin.AdminReportService.CitiesReport;
import com.eventora.admin.AdminReportService.RevenueReport;
import com.eventora.admin.AdminReportService.SignupsReport;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Report data for the admin charts. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin/reports")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminReportController {

    private static final String MONTHS = "The current month and the ones before it, 1 to 24 (India time)";
    private static final String EXCLUDE_DEMO = "Leave out rows from the demo data";

    private final AdminReportService reports;

    @GetMapping("/signups")
    @Operation(summary = "New customer and vendor accounts per month")
    public ApiResponse<SignupsReport> signups(@Parameter(description = MONTHS) @RequestParam(defaultValue = "6") int months,
                                              @Parameter(description = EXCLUDE_DEMO)
                                              @RequestParam(defaultValue = "false") boolean excludeDemo) {
        return ApiResponse.ok(reports.signups(months, excludeDemo));
    }

    @GetMapping("/bookings")
    @Operation(summary = "Bookings requested, confirmed and cancelled per month")
    public ApiResponse<BookingsReport> bookings(@Parameter(description = MONTHS) @RequestParam(defaultValue = "6") int months,
                                                @Parameter(description = EXCLUDE_DEMO)
                                                @RequestParam(defaultValue = "false") boolean excludeDemo) {
        return ApiResponse.ok(reports.bookings(months, excludeDemo));
    }

    @GetMapping("/revenue")
    @Operation(summary = "Agreed booking value and payments confirmed less refunds per month (recorded, not moved)")
    public ApiResponse<RevenueReport> revenue(@Parameter(description = MONTHS) @RequestParam(defaultValue = "6") int months,
                                              @Parameter(description = EXCLUDE_DEMO)
                                              @RequestParam(defaultValue = "false") boolean excludeDemo) {
        return ApiResponse.ok(reports.revenue(months, excludeDemo));
    }

    @GetMapping("/categories")
    @Operation(summary = "Bookings per service category in the period, with the vendors offering it")
    public ApiResponse<CategoriesReport> categories(@Parameter(description = MONTHS)
                                                    @RequestParam(defaultValue = "6") int months,
                                                    @Parameter(description = EXCLUDE_DEMO)
                                                    @RequestParam(defaultValue = "false") boolean excludeDemo) {
        return ApiResponse.ok(reports.categories(months, excludeDemo));
    }

    @GetMapping("/cities")
    @Operation(summary = "Bookings per city in the period, with the vendors and events there")
    public ApiResponse<CitiesReport> cities(@Parameter(description = MONTHS) @RequestParam(defaultValue = "6") int months,
                                            @Parameter(description = EXCLUDE_DEMO)
                                            @RequestParam(defaultValue = "false") boolean excludeDemo) {
        return ApiResponse.ok(reports.cities(months, excludeDemo));
    }
}
