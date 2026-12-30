package com.eventora.admin;

import com.eventora.admin.AdminUserService.AdminUserDto;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.user.Role;
import com.eventora.user.UserStatus;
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

/** Accounts of every role. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin/users")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminUserController {

    private final AdminUserService service;

    public record UserStatusRequest(UserStatus status, String reason) {}

    @GetMapping
    @Operation(summary = "Users of every role, newest first; q matches name, email, phone or business name")
    public ApiResponse<PageResponse<AdminUserDto>> users(@RequestParam(required = false) String q,
                                                         @RequestParam(required = false) Role role,
                                                         @RequestParam(required = false) UserStatus status,
                                                         @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                         @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(service.list(q, role, status, page, size));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Suspend (reason required) or reactivate an account (logged). Suspending ends its sign-ins")
    public ApiResponse<AdminUserDto> setStatus(AuthUser admin, @PathVariable Long id,
                                               @RequestBody UserStatusRequest request) {
        AdminUserDto user = service.setStatus(admin, id, request.status(), request.reason());
        return ApiResponse.ok(user, user.status() == UserStatus.SUSPENDED ? "Account suspended." : "Account active.");
    }
}
