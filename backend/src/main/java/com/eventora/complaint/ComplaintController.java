package com.eventora.complaint;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.complaint.ComplaintService.MyComplaintDto;
import com.eventora.complaint.ComplaintService.RaiseComplaintRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Complaints raised by customers and vendors (SecurityConfig). */
@RestController
@RequestMapping("/api/complaints")
@RequiredArgsConstructor
@Tag(name = "Complaints", description = "Raise a complaint and follow its answer")
@SecurityRequirement(name = "bearer")
public class ComplaintController {

    private final ComplaintService complaints;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Raise a complaint, optionally about one of your bookings (a few open at a time)")
    public ApiResponse<MyComplaintDto> raise(AuthUser user, @RequestBody RaiseComplaintRequest request) {
        return ApiResponse.ok(complaints.raise(user, request), "Complaint sent. An admin will look at it.");
    }

    @GetMapping("/mine")
    @Operation(summary = "Your complaints, newest first")
    public ApiResponse<PageResponse<MyComplaintDto>> mine(AuthUser user,
                                                          @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                          @RequestParam(defaultValue = "10") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(complaints.mine(user, page, size));
    }
}
