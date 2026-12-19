package com.eventora.home;

import com.eventora.common.api.ApiResponse;
import com.eventora.home.HomeService.HomeFeedDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@Tag(name = "Home", description = "Homepage feed (public)")
public class HomeController {

    private final HomeService homeService;

    @GetMapping("/api/home")
    @Operation(summary = "Everything the homepage needs: stats, categories, trending events, featured vendors and budget packages")
    public ApiResponse<HomeFeedDto> home() {
        return ApiResponse.ok(homeService.feed());
    }
}
