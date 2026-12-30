package com.eventora.review;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.review.ReviewDtos.ReplyRequest;
import com.eventora.review.ReviewDtos.ReviewDto;
import com.eventora.review.ReviewDtos.ReviewPage;
import com.eventora.review.ReviewDtos.ReviewRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Verified reviews. A vendor's reviews are public; writing one is for the booking's customer and
 * replying for the vendor (see SecurityConfig).
 */
@RestController
@RequiredArgsConstructor
@Tag(name = "Reviews", description = "Verified reviews of completed bookings")
public class ReviewController {

    private final ReviewService reviewService;

    @GetMapping("/api/vendors/{slug}/reviews")
    @Operation(summary = "An approved vendor's reviews, newest first, with the star summary (public)")
    public ApiResponse<ReviewPage> forVendor(@PathVariable String slug,
                                             @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                             @RequestParam(defaultValue = "5") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(reviewService.forVendor(slug, page, size));
    }

    @GetMapping("/api/vendors/me/reviews")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "My reviews as a vendor, newest first, with the star summary")
    public ApiResponse<ReviewPage> mine(AuthUser user,
                                        @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                        @RequestParam(defaultValue = "10") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(reviewService.mine(user.id(), page, size));
    }

    @PostMapping("/api/reviews")
    @ResponseStatus(HttpStatus.CREATED)
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Review one of my completed bookings (customer, once a booking)")
    public ApiResponse<ReviewDto> create(AuthUser user, @Valid @RequestBody ReviewRequest request) {
        return ApiResponse.ok(reviewService.create(user.id(), request), "Thank you. Your review is published.");
    }

    @PutMapping("/api/reviews/{id}/reply")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Add or replace my public reply to a review of my business (vendor)")
    public ApiResponse<ReviewDto> reply(AuthUser user, @PathVariable Long id, @Valid @RequestBody ReplyRequest request) {
        return ApiResponse.ok(reviewService.reply(user.id(), id, request), "Reply saved.");
    }
}
