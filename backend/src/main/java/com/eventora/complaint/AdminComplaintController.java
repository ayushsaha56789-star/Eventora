package com.eventora.complaint;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.complaint.ComplaintService.AdminComplaintDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Every complaint, and acting on one. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin/complaints")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminComplaintController {

    private final ComplaintService complaints;

    public record ComplaintActionRequest(ComplaintAction action, String note) {}

    @GetMapping
    @Operation(summary = "Complaints: open and in review first, then newest")
    public ApiResponse<PageResponse<AdminComplaintDto>> list(AuthUser admin,
                                                             @RequestParam(required = false) String q,
                                                             @RequestParam(required = false) ComplaintStatus status,
                                                             @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                             @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(complaints.list(admin, q, status, page, size));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Take, resolve (note required), close (note optional) or reopen a complaint (logged)")
    public ApiResponse<AdminComplaintDto> act(AuthUser admin, @PathVariable Long id,
                                              @RequestBody ComplaintActionRequest request) {
        AdminComplaintDto result = complaints.act(admin, id, request.action(), request.note());
        String message = switch (request.action()) {
            case TAKE -> "Complaint taken.";
            case RESOLVE -> "Complaint resolved.";
            case CLOSE -> "Complaint closed.";
            case REOPEN -> "Complaint reopened.";
        };
        return ApiResponse.ok(result, message);
    }
}
