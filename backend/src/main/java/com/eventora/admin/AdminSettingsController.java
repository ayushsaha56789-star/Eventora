package com.eventora.admin;

import com.eventora.admin.ActivityLogService.ActivityDto;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.notification.NotificationTexts;
import com.eventora.setting.PlatformSettings;
import com.eventora.setting.PlatformSettings.PlatformSettingDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Platform settings and the activity log. Admins only (SecurityConfig). */
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Admin-only endpoints")
@SecurityRequirement(name = "bearer")
public class AdminSettingsController {

    private static final String LANGUAGE = "\"hi\" for Hindi descriptions; English otherwise";

    private final PlatformSettings settings;
    private final ActivityLogService activity;

    public record SettingsUpdateRequest(Map<String, String> values) {}

    @GetMapping("/settings")
    @Operation(summary = "Every platform setting with its value, type, limits and description")
    public ApiResponse<List<PlatformSettingDto>> settings(@Parameter(description = LANGUAGE)
                                                          @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE,
                                                                  required = false) String language) {
        return ApiResponse.ok(settings.list(NotificationTexts.fromAcceptLanguage(language)));
    }

    @PutMapping("/settings")
    @Operation(summary = "Change settings: only the keys sent change (logged)")
    public ApiResponse<List<PlatformSettingDto>> updateSettings(AuthUser admin, @RequestBody SettingsUpdateRequest request,
                                                                @Parameter(description = LANGUAGE)
                                                                @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE,
                                                                        required = false) String language) {
        return ApiResponse.ok(settings.update(admin, request.values(), NotificationTexts.fromAcceptLanguage(language)),
                "Settings saved.");
    }

    @GetMapping("/activity-logs")
    @Operation(summary = "The admin activity log, newest first")
    public ApiResponse<PageResponse<ActivityDto>> activity(@RequestParam(required = false) ActivityAction action,
                                                           @RequestParam(required = false) ActivityTarget targetType,
                                                           @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                           @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return ApiResponse.ok(activity.list(action, targetType, page, size));
    }
}
