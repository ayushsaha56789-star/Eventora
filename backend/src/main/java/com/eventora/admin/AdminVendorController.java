package com.eventora.admin;

import com.eventora.admin.AdminVendorService.AdminVendorDetail;
import com.eventora.admin.AdminVendorService.AdminVendorRow;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.vendor.VerificationStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The vendor verification queue and decisions. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin/vendors")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminVendorController {

    private final AdminVendorService service;

    /** The body is optional for approving and reinstating. */
    public record VendorDecisionRequest(String reason) {}

    @GetMapping
    @Operation(summary = "Vendors, pending first; no status means all. q matches business, owner, email or city")
    public ApiResponse<PageResponse<AdminVendorRow>> vendors(@RequestParam(required = false) VerificationStatus status,
                                                             @RequestParam(required = false) String q,
                                                             @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                             @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(service.list(status, q, page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "A vendor's full profile, bookings by status and verification history")
    public ApiResponse<AdminVendorDetail> vendor(@PathVariable Long id) {
        return ApiResponse.ok(service.detail(id));
    }

    @PostMapping("/{id}/approve")
    @Operation(summary = "Approve a pending or rejected vendor (logged; the vendor is notified)")
    public ApiResponse<AdminVendorDetail> approve(AuthUser admin, @PathVariable Long id,
                                                  @RequestBody(required = false) VendorDecisionRequest request) {
        return ApiResponse.ok(service.decide(admin, id, VendorAction.APPROVE, reason(request)), "Vendor approved.");
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Reject a pending vendor: reason required (logged; the vendor is notified)")
    public ApiResponse<AdminVendorDetail> reject(AuthUser admin, @PathVariable Long id,
                                                 @RequestBody(required = false) VendorDecisionRequest request) {
        return ApiResponse.ok(service.decide(admin, id, VendorAction.REJECT, reason(request)), "Vendor rejected.");
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend an approved vendor: reason required (logged; the vendor is notified)")
    public ApiResponse<AdminVendorDetail> suspend(AuthUser admin, @PathVariable Long id,
                                                  @RequestBody(required = false) VendorDecisionRequest request) {
        return ApiResponse.ok(service.decide(admin, id, VendorAction.SUSPEND, reason(request)), "Vendor suspended.");
    }

    @PostMapping("/{id}/reinstate")
    @Operation(summary = "Reinstate a suspended vendor (logged; the vendor is notified)")
    public ApiResponse<AdminVendorDetail> reinstate(AuthUser admin, @PathVariable Long id,
                                                    @RequestBody(required = false) VendorDecisionRequest request) {
        return ApiResponse.ok(service.decide(admin, id, VendorAction.REINSTATE, reason(request)), "Vendor reinstated.");
    }

    private static String reason(VendorDecisionRequest request) {
        return request == null ? null : request.reason();
    }
}
