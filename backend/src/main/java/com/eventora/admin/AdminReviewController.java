package com.eventora.admin;

import com.eventora.admin.ReviewModerationService.AdminReviewDto;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.review.ReviewStatus;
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

/** Review moderation. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin/reviews")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminReviewController {

    private final ReviewModerationService moderation;

    public record ReviewStatusRequest(ReviewStatus status, String note) {}

    @GetMapping
    @Operation(summary = "Reviews: reported first, then newest")
    public ApiResponse<PageResponse<AdminReviewDto>> list(@RequestParam(required = false) String q,
                                                          @RequestParam(required = false) ReviewStatus status,
                                                          @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                          @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(moderation.list(q, status, page, size));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Publish (or keep) a review, or hide it with a note; resolves its reports (logged)")
    public ApiResponse<AdminReviewDto> setStatus(AuthUser admin, @PathVariable Long id,
                                                 @RequestBody ReviewStatusRequest request) {
        AdminReviewDto result = moderation.setStatus(admin, id, request.status(), request.note());
        return ApiResponse.ok(result, result.status() == ReviewStatus.HIDDEN ? "Review hidden." : "Review published.");
    }
}
