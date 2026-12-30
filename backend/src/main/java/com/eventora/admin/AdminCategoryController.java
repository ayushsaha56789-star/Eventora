package com.eventora.admin;

import com.eventora.admin.AdminCategoryService.AdminEventCategoryDto;
import com.eventora.admin.AdminCategoryService.AdminVendorCategoryDto;
import com.eventora.admin.AdminCategoryService.EventCategoryRequest;
import com.eventora.admin.AdminCategoryService.VendorCategoryRequest;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Event types and service categories, active or not. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin/categories")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminCategoryController {

    private final AdminCategoryService service;

    @GetMapping("/events")
    @Operation(summary = "Every event type, with the number of events using it")
    public ApiResponse<List<AdminEventCategoryDto>> eventCategories() {
        return ApiResponse.ok(service.eventCategories());
    }

    @PostMapping("/events")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add an event type (logged)")
    public ApiResponse<AdminEventCategoryDto> createEvent(AuthUser admin, @Valid @RequestBody EventCategoryRequest request) {
        return ApiResponse.ok(service.createEvent(admin, request), "Category added.");
    }

    @PutMapping("/events/{id}")
    @Operation(summary = "Edit an event type; the code can't change (logged)")
    public ApiResponse<AdminEventCategoryDto> updateEvent(AuthUser admin, @PathVariable Long id,
                                                          @Valid @RequestBody EventCategoryRequest request) {
        return ApiResponse.ok(service.updateEvent(admin, id, request), "Category saved.");
    }

    @DeleteMapping("/events/{id}")
    @Operation(summary = "Delete an event type no event uses (logged)")
    public ApiResponse<Void> deleteEvent(AuthUser admin, @PathVariable Long id) {
        service.deleteEvent(admin, id);
        return ApiResponse.ok(null, "Category deleted.");
    }

    @GetMapping("/vendors")
    @Operation(summary = "Every service category, with the number of vendors offering it")
    public ApiResponse<List<AdminVendorCategoryDto>> vendorCategories() {
        return ApiResponse.ok(service.vendorCategories());
    }

    @PostMapping("/vendors")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a service category (logged)")
    public ApiResponse<AdminVendorCategoryDto> createVendor(AuthUser admin,
                                                            @Valid @RequestBody VendorCategoryRequest request) {
        return ApiResponse.ok(service.createVendor(admin, request), "Category added.");
    }

    @PutMapping("/vendors/{id}")
    @Operation(summary = "Edit a service category; the code can't change (logged)")
    public ApiResponse<AdminVendorCategoryDto> updateVendor(AuthUser admin, @PathVariable Long id,
                                                            @Valid @RequestBody VendorCategoryRequest request) {
        return ApiResponse.ok(service.updateVendor(admin, id, request), "Category saved.");
    }

    @DeleteMapping("/vendors/{id}")
    @Operation(summary = "Delete a service category no vendor offers (logged)")
    public ApiResponse<Void> deleteVendor(AuthUser admin, @PathVariable Long id) {
        service.deleteVendor(admin, id);
        return ApiResponse.ok(null, "Category deleted.");
    }
}
