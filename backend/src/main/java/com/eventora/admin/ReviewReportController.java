package com.eventora.admin;

import com.eventora.admin.ReviewModerationService.ReviewReportDto;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Reporting a review to the admins. Customers and vendors (SecurityConfig). */
@RestController
@RequiredArgsConstructor
@Tag(name = "Reviews", description = "Verified reviews of completed bookings")
@SecurityRequirement(name = "bearer")
public class ReviewReportController {

    private final ReviewModerationService moderation;

    public record ReportReviewRequest(String reason) {}

    @PostMapping("/api/reviews/{id}/flag")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Report a review to the admins, with a reason (once a review)")
    public ApiResponse<ReviewReportDto> report(AuthUser user, @PathVariable Long id,
                                               @RequestBody ReportReviewRequest request) {
        return ApiResponse.ok(moderation.report(user, id, request.reason()),
                "Thank you. An admin will look at this review.");
    }
}
