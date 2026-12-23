package com.eventora.notification;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.api.PageResponse;
import com.eventora.notification.NotificationService.MarkedReadDto;
import com.eventora.notification.NotificationService.NotificationDto;
import com.eventora.notification.NotificationService.UnreadCountDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Any signed-in user. Titles and texts are in the language of the Accept-Language header: Hindi for
 * "hi", English otherwise. Notifications from before this existed stay in English.
 */
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Notifications", description = "In-app notifications")
public class NotificationController {

    private static final String LANGUAGE = "\"hi\" for Hindi texts; English otherwise";

    private final NotificationService notificationService;

    @GetMapping
    @Operation(summary = "My notifications, newest first")
    public ApiResponse<PageResponse<NotificationDto>> list(AuthUser user,
                                                           @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                                                           @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size,
                                                           @Parameter(description = LANGUAGE)
                                                           @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE,
                                                                   required = false) String language) {
        return ApiResponse.ok(notificationService.list(user.id(), page, size,
                NotificationTexts.fromAcceptLanguage(language)));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "How many notifications are unread")
    public ApiResponse<UnreadCountDto> unreadCount(AuthUser user) {
        return ApiResponse.ok(notificationService.unreadCount(user.id()));
    }

    @PostMapping("/{id}/read")
    @Operation(summary = "Mark one notification as read")
    public ApiResponse<NotificationDto> markRead(AuthUser user, @PathVariable Long id,
                                                 @Parameter(description = LANGUAGE)
                                                 @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE,
                                                         required = false) String language) {
        return ApiResponse.ok(notificationService.markRead(user.id(), id, NotificationTexts.fromAcceptLanguage(language)));
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all my notifications as read")
    public ApiResponse<MarkedReadDto> markAllRead(AuthUser user) {
        return ApiResponse.ok(notificationService.markAllRead(user.id()));
    }
}
