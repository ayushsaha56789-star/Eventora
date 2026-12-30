package com.eventora.admin;

import com.eventora.admin.AdminOversightService.AdminBookingRow;
import com.eventora.admin.AdminOversightService.AdminPaymentPage;
import com.eventora.booking.BookingStatus;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.payment.PaymentMethod;
import com.eventora.payment.PaymentRecordStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Bookings and payment records across the platform, read only. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminOversightController {

    private final AdminOversightService service;

    @GetMapping("/bookings")
    @Operation(summary = "All bookings, newest first; q matches reference, customer, vendor or event title")
    public ApiResponse<PageResponse<AdminBookingRow>> bookings(@RequestParam(required = false) String q,
                                                               @RequestParam(required = false) BookingStatus status,
                                                               @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                               @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(service.bookings(q, status, page, size));
    }

    @GetMapping("/payments")
    @Operation(summary = "Payment records, newest first, with totals over everything the filter matches")
    public ApiResponse<AdminPaymentPage> payments(@RequestParam(required = false) PaymentRecordStatus status,
                                                  @RequestParam(required = false) PaymentMethod method,
                                                  @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                  @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(service.payments(status, method, page, size));
    }
}
