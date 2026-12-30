package com.eventora.ai;

import com.eventora.ai.AiDtos.ActionRequest;
import com.eventora.ai.AiDtos.ApplyResultDto;
import com.eventora.ai.AiDtos.ChatRequest;
import com.eventora.ai.AiDtos.ConversationDto;
import com.eventora.ai.AiDtos.ConversationSummaryDto;
import com.eventora.ai.AiDtos.ExchangeDto;
import com.eventora.ai.AiDtos.StatusDto;
import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.common.web.FixedWindowLimiter;
import com.eventora.config.AiProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Clock;
import java.util.List;
import java.util.function.Supplier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The AI assistant. Customers only, except the status, which any signed-in user may read (see
 * SecurityConfig). Questions and quick tools are also limited per customer over a short window,
 * on top of the daily limit of model answers.
 */
@RestController
@RequestMapping("/api/ai")
@SecurityRequirement(name = "bearer")
@Tag(name = "AI assistant", description = "Event-planning help, with built-in answers when the AI is off")
public class AiController {

    private final AiService aiService;
    private final FixedWindowLimiter limiter;

    public AiController(AiService aiService, AiProperties properties, Clock clock) {
        this.aiService = aiService;
        this.limiter = new FixedWindowLimiter(properties.maxRequests(), properties.window(), clock);
    }

    @GetMapping("/status")
    @Operation(summary = "Whether the AI can answer now, and the customer's answers left today")
    public ApiResponse<StatusDto> status(AuthUser user) {
        return ApiResponse.ok(aiService.status(user.id()));
    }

    @PostMapping("/chat")
    @Operation(summary = "Ask a question, in a new conversation or an earlier one (needs the AI)")
    public ApiResponse<ExchangeDto> chat(AuthUser user, @Valid @RequestBody ChatRequest request,
                                         HttpServletResponse response) {
        limit(user, response);
        return ApiResponse.ok(retryAfter(response, () -> aiService.chat(user.id(), request)));
    }

    @PostMapping("/actions/{action}")
    @Operation(summary = "Run a quick tool for one of the customer's events (always answers)")
    public ApiResponse<ExchangeDto> runAction(AuthUser user, @PathVariable String action,
                                              @Valid @RequestBody ActionRequest request,
                                              HttpServletResponse response) {
        limit(user, response);
        return ApiResponse.ok(retryAfter(response, () -> aiService.runAction(user.id(), action, request)));
    }

    @GetMapping("/conversations")
    @Operation(summary = "The customer's 50 latest conversations, newest first")
    public ApiResponse<List<ConversationSummaryDto>> conversations(AuthUser user) {
        return ApiResponse.ok(aiService.conversations(user.id()));
    }

    @GetMapping("/conversations/{id}")
    @Operation(summary = "One conversation with all its messages, oldest first")
    public ApiResponse<ConversationDto> conversation(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(aiService.conversation(user.id(), id));
    }

    @DeleteMapping("/conversations/{id}")
    @Operation(summary = "Delete a conversation and its messages")
    public ApiResponse<Void> deleteConversation(AuthUser user, @PathVariable Long id) {
        aiService.deleteConversation(user.id(), id);
        return ApiResponse.ok(null, "Conversation deleted.");
    }

    @PostMapping("/messages/{id}/apply")
    @Operation(summary = "Add a checklist answer's tasks to its event's checklist, once (OWNER or EDITOR)")
    public ApiResponse<ApplyResultDto> apply(AuthUser user, @PathVariable Long id) {
        ApplyResultDto result = aiService.apply(user.id(), id);
        return ApiResponse.ok(result, aiService.appliedText(user.id(), result.added()));
    }

    private void limit(AuthUser user, HttpServletResponse response) {
        String key = "user:" + user.id();
        if (!limiter.tryAcquire(key)) {
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(limiter.retryAfterSeconds(key)));
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS",
                    "Too many questions in a short time. Please wait a little and try again.");
        }
    }

    private static <T> T retryAfter(HttpServletResponse response, Supplier<T> call) {
        try {
            return call.get();
        } catch (AiService.RetryLater e) {
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(e.seconds()));
            throw e;
        }
    }
}
