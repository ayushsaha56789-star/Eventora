package com.eventora.favourite;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.favourite.FavouriteService.FavouriteDto;
import com.eventora.favourite.FavouriteService.FavouriteStatusDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Size;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Customers only (see SecurityConfig). */
@RestController
@RequestMapping("/api/favourites")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Favourites", description = "Vendors a customer has saved")
public class FavouriteController {

    private final FavouriteService favouriteService;

    @GetMapping
    @Operation(summary = "My favourite vendors, newest first")
    public ApiResponse<List<FavouriteDto>> list(AuthUser user) {
        return ApiResponse.ok(favouriteService.list(user.id()));
    }

    @PutMapping("/{slug}")
    @Operation(summary = "Save a vendor (does nothing if already saved)")
    public ApiResponse<FavouriteStatusDto> add(AuthUser user, @PathVariable @Size(max = 140) String slug) {
        return ApiResponse.ok(favouriteService.add(user.id(), slug), "Saved to your favourites.");
    }

    @DeleteMapping("/{slug}")
    @Operation(summary = "Remove a vendor from favourites (does nothing if not saved)")
    public ApiResponse<FavouriteStatusDto> remove(AuthUser user, @PathVariable @Size(max = 140) String slug) {
        return ApiResponse.ok(favouriteService.remove(user.id(), slug), "Removed from your favourites.");
    }
}
