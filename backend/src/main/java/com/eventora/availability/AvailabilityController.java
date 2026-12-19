package com.eventora.availability;

import com.eventora.availability.AvailabilityService.AvailabilityDto;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public (see SecurityConfig). */
@RestController
@RequiredArgsConstructor
@Tag(name = "Vendors")
public class AvailabilityController {

    private final AvailabilityService availabilityService;

    @GetMapping("/api/vendors/{slug}/availability")
    @Operation(summary = "Busy days of an approved vendor: blocked days and confirmed booking times (India time)")
    public ApiResponse<AvailabilityDto> availability(
            @PathVariable String slug,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ApiResponse.ok(availabilityService.forVendor(slug, from, to));
    }
}
