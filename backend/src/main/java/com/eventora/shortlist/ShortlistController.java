package com.eventora.shortlist;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.shortlist.ShortlistDtos.AddRequest;
import com.eventora.shortlist.ShortlistDtos.ItemDto;
import com.eventora.shortlist.ShortlistDtos.ShortlistDto;
import com.eventora.shortlist.ShortlistDtos.VoteRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The vendors and packages the people planning an event are weighing up. Customers only (see SecurityConfig). */
@RestController
@RequestMapping("/api/events/{id}/shortlist")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Shortlist", description = "Vendors and packages the team is considering, and their votes")
public class ShortlistController {

    private final ShortlistService shortlistService;

    @GetMapping
    @Operation(summary = "The event's shortlist with everyone's votes")
    public ApiResponse<ShortlistDto> list(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(shortlistService.list(user.id(), id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Put a vendor, or one of its packages, on the shortlist (owner and editors)")
    public ApiResponse<ItemDto> add(AuthUser user, @PathVariable Long id, @Valid @RequestBody AddRequest request) {
        return ApiResponse.ok(shortlistService.add(user.id(), id, request), "Added to the shortlist.");
    }

    @DeleteMapping("/{itemId}")
    @Operation(summary = "Take an option off the shortlist (owner, editors, or whoever added it)")
    public ApiResponse<Void> remove(AuthUser user, @PathVariable Long id, @PathVariable Long itemId) {
        shortlistService.remove(user.id(), id, itemId);
        return ApiResponse.ok(null, "Removed from the shortlist.");
    }

    @PostMapping("/{itemId}/vote")
    @Operation(summary = "Vote UP or DOWN on an option (any member); null takes your vote back")
    public ApiResponse<ItemDto> vote(AuthUser user, @PathVariable Long id, @PathVariable Long itemId,
                                     @RequestBody VoteRequest request) {
        return ApiResponse.ok(shortlistService.vote(user.id(), id, itemId, request));
    }
}
