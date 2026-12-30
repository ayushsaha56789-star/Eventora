package com.eventora.vendor;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.vendor.StudioDtos.MyPackageDto;
import com.eventora.vendor.StudioDtos.MyServiceDto;
import com.eventora.vendor.StudioDtos.PackageRequest;
import com.eventora.vendor.StudioDtos.ServiceRequest;
import com.eventora.vendor.StudioDtos.VendorProfileFormDto;
import com.eventora.vendor.StudioDtos.VendorProfileRequest;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The vendor's own business profile, services and packages. Vendors only (see SecurityConfig). */
@RestController
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Vendor studio", description = "The signed-in vendor's profile, services and packages")
public class StudioController {

    private final StudioProfileService profileService;
    private final OfferingService offeringService;

    // ---- Business profile ----

    @GetMapping("/api/vendors/me/profile")
    @Operation(summary = "My full business profile, private contact details included")
    public ApiResponse<VendorProfileFormDto> profile(AuthUser user) {
        return ApiResponse.ok(profileService.get(user.id()));
    }

    @PutMapping("/api/vendors/me/profile")
    @Operation(summary = "Save my business profile (send the version you loaded; an older one gives 409)")
    public ApiResponse<VendorProfileFormDto> saveProfile(AuthUser user, @Valid @RequestBody VendorProfileRequest request) {
        return ApiResponse.ok(profileService.update(user.id(), request), "Profile saved.");
    }

    // ---- Services ----

    @GetMapping("/api/vendors/me/services")
    @Operation(summary = "All my services with their packages, paused ones included")
    public ApiResponse<List<MyServiceDto>> services(AuthUser user) {
        return ApiResponse.ok(offeringService.list(user.id()));
    }

    @PostMapping("/api/services")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a service (at most 20) under one of my categories")
    public ApiResponse<MyServiceDto> createService(AuthUser user, @Valid @RequestBody ServiceRequest request) {
        return ApiResponse.ok(offeringService.createService(user.id(), request), "Service added.");
    }

    @PutMapping("/api/services/{id}")
    @Operation(summary = "Change or pause one of my services")
    public ApiResponse<MyServiceDto> updateService(AuthUser user, @PathVariable Long id,
                                                   @Valid @RequestBody ServiceRequest request) {
        return ApiResponse.ok(offeringService.updateService(user.id(), id, request), "Service saved.");
    }

    @DeleteMapping("/api/services/{id}")
    @Operation(summary = "Delete one of my services and its packages (refused if a booking uses one)")
    public ApiResponse<Void> deleteService(AuthUser user, @PathVariable Long id) {
        offeringService.deleteService(user.id(), id);
        return ApiResponse.ok(null, "Service deleted.");
    }

    // ---- Packages ----

    @PostMapping("/api/packages")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a package (at most 12 a service) to one of my services")
    public ApiResponse<MyPackageDto> createPackage(AuthUser user, @Valid @RequestBody PackageRequest request) {
        return ApiResponse.ok(offeringService.createPackage(user.id(), request), "Package added.");
    }

    @PutMapping("/api/packages/{id}")
    @Operation(summary = "Change, pause or move one of my packages (existing bookings keep their own copy)")
    public ApiResponse<MyPackageDto> updatePackage(AuthUser user, @PathVariable Long id,
                                                   @Valid @RequestBody PackageRequest request) {
        return ApiResponse.ok(offeringService.updatePackage(user.id(), id, request), "Package saved.");
    }

    @DeleteMapping("/api/packages/{id}")
    @Operation(summary = "Delete one of my packages (refused if a booking uses it)")
    public ApiResponse<Void> deletePackage(AuthUser user, @PathVariable Long id) {
        offeringService.deletePackage(user.id(), id);
        return ApiResponse.ok(null, "Package deleted.");
    }
}
