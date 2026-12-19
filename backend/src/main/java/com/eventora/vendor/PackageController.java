package com.eventora.vendor;

import com.eventora.common.api.ApiResponse;
import com.eventora.vendor.VendorDtos.ComparedPackageDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/packages")
@RequiredArgsConstructor
@Tag(name = "Packages", description = "Public package data")
public class PackageController {

    private final VendorService vendorService;

    @GetMapping("/compare")
    @Operation(summary = "Compare up to 3 packages side by side",
            description = "Returns the packages in the order given. All must be active and from approved vendors.")
    public ApiResponse<List<ComparedPackageDto>> compare(
            @Parameter(description = "Package ids, comma separated, e.g. 4,9,12")
            @RequestParam List<Long> ids) {
        return ApiResponse.ok(vendorService.compare(ids));
    }
}
