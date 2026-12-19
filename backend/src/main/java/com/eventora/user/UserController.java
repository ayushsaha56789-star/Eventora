package com.eventora.user;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.user.UserDtos.UpdateProfileRequest;
import com.eventora.user.UserDtos.UserProfileDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
@Tag(name = "Account", description = "The signed-in user's own account")
@SecurityRequirement(name = "bearer")
public class UserController {

    private final UserService userService;

    @GetMapping("/me")
    @Operation(summary = "My account, including my customer or vendor details")
    public ApiResponse<UserProfileDto> me(AuthUser user) {
        return ApiResponse.ok(userService.profile(user.id()));
    }

    @PatchMapping("/me")
    @Operation(summary = "Update my name, phone, language or (customers) city")
    public ApiResponse<UserProfileDto> update(AuthUser user, @Valid @RequestBody UpdateProfileRequest request) {
        return ApiResponse.ok(userService.update(user.id(), request), "Profile updated.");
    }
}
