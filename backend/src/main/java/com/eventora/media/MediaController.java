package com.eventora.media;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.ApiResponse;
import com.eventora.media.MediaDtos.CaptionRequest;
import com.eventora.media.MediaDtos.VendorMediaDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * The vendor's photo gallery (vendors only, under /api/vendors/me) and the photos themselves
 * ({@code GET /api/media/{id}}, public: covers appear on vendor cards).
 */
@RestController
@RequiredArgsConstructor
@Tag(name = "Photos", description = "A vendor's photo gallery and the photo files")
public class MediaController {

    /** A photo's bytes never change for its id, so browsers may keep it for a year. */
    private static final CacheControl FOREVER = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();

    private final MediaService mediaService;
    private final PhotoUploadGate uploadGate;

    @GetMapping("/api/vendors/me/media")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "My photos: the cover first, then newest first")
    public ApiResponse<List<VendorMediaDto>> list(AuthUser user) {
        return ApiResponse.ok(mediaService.list(user.id()));
    }

    @PostMapping(path = "/api/vendors/me/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Upload a photo (JPEG, PNG or WebP, at most 5 MB; metadata such as GPS is removed)")
    public ApiResponse<VendorMediaDto> upload(AuthUser user, @RequestPart("file") MultipartFile file,
                                              @RequestParam(name = "caption", required = false) String caption,
                                              HttpServletResponse response) {
        VendorMediaDto saved = uploadGate.run(user.id(), response, () -> mediaService.upload(user.id(), file, caption));
        return ApiResponse.ok(saved, "Photo added.");
    }

    @PatchMapping("/api/vendors/me/media/{id}")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Change a photo's caption (blank removes it)")
    public ApiResponse<VendorMediaDto> caption(AuthUser user, @PathVariable Long id,
                                               @Valid @RequestBody CaptionRequest request) {
        return ApiResponse.ok(mediaService.setCaption(user.id(), id, request.caption()), "Caption saved.");
    }

    @PostMapping("/api/vendors/me/media/{id}/cover")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Make a photo the cover; returns the gallery in its new order")
    public ApiResponse<List<VendorMediaDto>> cover(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(mediaService.setCover(user.id(), id), "Cover photo changed.");
    }

    @DeleteMapping("/api/vendors/me/media/{id}")
    @SecurityRequirement(name = "bearer")
    @Operation(summary = "Delete a photo; deleting the cover makes the newest remaining photo the cover")
    public ApiResponse<Void> delete(AuthUser user, @PathVariable Long id) {
        mediaService.delete(user.id(), id);
        return ApiResponse.ok(null, "Photo deleted.");
    }

    @GetMapping("/api/media/{id}")
    @Operation(summary = "A photo file (public)")
    public ResponseEntity<byte[]> file(@PathVariable Long id,
                                       @RequestHeader(name = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch) {
        MediaService.Served photo = mediaService.find(id);
        String etag = "\"" + photo.sha256() + "\"";
        if (matches(ifNoneMatch, etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(FOREVER).build();
        }
        String extension = photo.contentType().substring(photo.contentType().indexOf('/') + 1).replace("jpeg", "jpg");
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.contentType()))
                .eTag(etag)
                .cacheControl(FOREVER)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline().filename("eventora-photo-" + id + "." + extension).build().toString())
                .body(mediaService.bytes(photo));
    }

    /** If-None-Match holds the ETag (or {@code *}); weak and strong forms both count for a GET. */
    private static boolean matches(String ifNoneMatch, String etag) {
        if (ifNoneMatch == null || ifNoneMatch.isBlank()) {
            return false;
        }
        return Arrays.stream(ifNoneMatch.split(","))
                .map(String::trim)
                .map(tag -> tag.startsWith("W/") ? tag.substring(2) : tag)
                .anyMatch(tag -> tag.equals("*") || tag.equals(etag));
    }
}
