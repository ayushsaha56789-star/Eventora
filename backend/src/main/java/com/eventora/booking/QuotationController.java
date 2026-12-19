package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.ReasonRequest;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The customer's answer to a quotation (customers only, see SecurityConfig). */
@RestController
@RequestMapping("/api/quotations")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Bookings")
public class QuotationController {

    private final QuotationService quotationService;

    @PostMapping("/{id}/accept")
    @Operation(summary = "Accept the quotation waiting for you. The booking becomes ACCEPTED")
    public ApiResponse<BookingDetailDto> accept(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(quotationService.accept(user, id), "Quotation accepted.");
    }

    @PostMapping("/{id}/decline")
    @Operation(summary = "Decline the quotation. The booking request is closed (REJECTED)")
    public ApiResponse<BookingDetailDto> decline(AuthUser user, @PathVariable Long id,
                                                 @Valid @RequestBody ReasonRequest request) {
        return ApiResponse.ok(quotationService.decline(user, id, request.reason()), "Quotation declined.");
    }
}
