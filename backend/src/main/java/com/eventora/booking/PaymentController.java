package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.NoteRequest;
import com.eventora.booking.BookingDtos.RefundRequest;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The vendor's side of payment records (vendors only, see SecurityConfig). */
@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Bookings")
public class PaymentController {

    private final PaymentService paymentService;

    @PostMapping("/{id}/confirm")
    @Operation(summary = "Confirm a payment the customer recorded, once received")
    public ApiResponse<BookingDetailDto> confirm(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(paymentService.confirm(user, id), "Payment confirmed.");
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Mark a payment the customer recorded as not received")
    public ApiResponse<BookingDetailDto> reject(AuthUser user, @PathVariable Long id,
                                                @Valid @RequestBody(required = false) NoteRequest request) {
        return ApiResponse.ok(paymentService.reject(user, id, request == null ? null : request.note()),
                "Payment marked as not received.");
    }

    @PostMapping("/{id}/refund")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Record a refund of a confirmed payment")
    public ApiResponse<BookingDetailDto> refund(AuthUser user, @PathVariable Long id,
                                                @Valid @RequestBody RefundRequest request) {
        return ApiResponse.ok(paymentService.refund(user, id, request), "Refund recorded.");
    }
}
