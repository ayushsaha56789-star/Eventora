package com.eventora.booking;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.BookingDto;
import com.eventora.booking.BookingDtos.CreateBookingRequest;
import com.eventora.booking.BookingDtos.HistoryDto;
import com.eventora.booking.BookingDtos.MessageDto;
import com.eventora.booking.BookingDtos.MessageRequest;
import com.eventora.booking.BookingDtos.PaymentDto;
import com.eventora.booking.BookingDtos.QuotationDto;
import com.eventora.booking.BookingDtos.QuotationRequest;
import com.eventora.booking.BookingDtos.ReasonRequest;
import com.eventora.booking.BookingDtos.RecordPaymentRequest;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Bookings for the signed-in customer or vendor. Creating one is customers only; the other calls
 * work for either party of the booking (see SecurityConfig). Anyone else gets 404.
 */
@RestController
@RequestMapping("/api/bookings")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Bookings", description = "Booking requests, quotations, payments and messages")
public class BookingController {

    private final BookingService bookingService;
    private final QuotationService quotationService;
    private final PaymentService paymentService;
    private final MessageService messageService;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Ask a vendor for a booking (customer)")
    public ApiResponse<BookingDetailDto> create(AuthUser user, @Valid @RequestBody CreateBookingRequest request) {
        return ApiResponse.ok(bookingService.create(user, request), "Booking request sent.");
    }

    @GetMapping
    @Operation(summary = "My bookings, newest first: as the customer (optionally for one event), or for my vendor profile")
    public ApiResponse<PageResponse<BookingDto>> list(AuthUser user,
                                                     @RequestParam(required = false) BookingStatus status,
                                                     @RequestParam(required = false) Long eventId,
                                                     @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                     @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(bookingService.list(user, status, eventId, page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "A booking with its quotations, status history and payments")
    public ApiResponse<BookingDetailDto> get(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.detail(user, id));
    }

    @GetMapping("/{id}/history")
    @Operation(summary = "Status changes, oldest first")
    public ApiResponse<List<HistoryDto>> history(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.history(user, id));
    }

    @PostMapping("/{id}/accept")
    @Operation(summary = "Accept a package request at its estimated price (vendor)")
    public ApiResponse<BookingDetailDto> accept(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.accept(user, id), "Booking accepted.");
    }

    @PostMapping("/{id}/reject")
    @Operation(summary = "Decline a request (vendor)")
    public ApiResponse<BookingDetailDto> reject(AuthUser user, @PathVariable Long id,
                                                @Valid @RequestBody ReasonRequest request) {
        return ApiResponse.ok(bookingService.reject(user, id, request.reason()), "Booking request declined.");
    }

    @PostMapping("/{id}/confirm")
    @Operation(summary = "Confirm an accepted booking (vendor). Refused if it overlaps a confirmed booking")
    public ApiResponse<BookingDetailDto> confirm(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.confirm(user, id), "Booking confirmed.");
    }

    @PostMapping("/{id}/complete")
    @Operation(summary = "Mark a confirmed booking as completed, once it has started (vendor)")
    public ApiResponse<BookingDetailDto> complete(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.complete(user, id), "Booking marked as completed.");
    }

    @PostMapping("/{id}/cancel")
    @Operation(summary = "Cancel a booking (customer: any open booking; vendor: accepted or confirmed)")
    public ApiResponse<BookingDetailDto> cancel(AuthUser user, @PathVariable Long id,
                                                @Valid @RequestBody ReasonRequest request) {
        return ApiResponse.ok(bookingService.cancel(user, id, request.reason()), "Booking cancelled.");
    }

    @GetMapping("/{id}/quotations")
    @Operation(summary = "Quotations, newest first")
    public ApiResponse<List<QuotationDto>> quotations(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.detail(user, id).quotations());
    }

    @PostMapping("/{id}/quotations")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Send a quotation (vendor). It replaces any quotation still waiting")
    public ApiResponse<BookingDetailDto> sendQuotation(AuthUser user, @PathVariable Long id,
                                                       @Valid @RequestBody QuotationRequest request) {
        return ApiResponse.ok(quotationService.send(user, id, request), "Quotation sent.");
    }

    @GetMapping("/{id}/payments")
    @Operation(summary = "Payment records, oldest first")
    public ApiResponse<List<PaymentDto>> payments(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(bookingService.detail(user, id).payments());
    }

    @PostMapping("/{id}/payments")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Record a payment made outside the app, or a simulated one. No money moves")
    public ApiResponse<BookingDetailDto> recordPayment(AuthUser user, @PathVariable Long id,
                                                       @Valid @RequestBody RecordPaymentRequest request) {
        return ApiResponse.ok(paymentService.record(user, id, request), "Payment recorded.");
    }

    @GetMapping("/{id}/messages")
    @Operation(summary = "The message thread, oldest first. Marks the other party's messages as read")
    public ApiResponse<List<MessageDto>> messages(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(messageService.list(user, id));
    }

    @PostMapping("/{id}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Send a message to the other party")
    public ApiResponse<MessageDto> sendMessage(AuthUser user, @PathVariable Long id,
                                               @Valid @RequestBody MessageRequest request) {
        return ApiResponse.ok(messageService.send(user, id, request.body()));
    }
}
