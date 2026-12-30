package com.eventora.media;

import jakarta.validation.constraints.Size;
import java.time.Instant;

public final class MediaDtos {

    private MediaDtos() {
    }

    /** A photo in the vendor's gallery; {@code url} is served by {@code GET /api/media/{id}}. */
    public record VendorMediaDto(Long id, String url, String caption, boolean cover, Integer width, Integer height,
                                 int sizeBytes, Instant createdAt) {
        static VendorMediaDto from(VendorMedia m) {
            return new VendorMediaDto(m.getId(), m.url(), m.getCaption(), m.isCover(), m.getWidth(), m.getHeight(),
                    m.getSizeBytes(), m.getCreatedAt());
        }
    }

    /** Blank or null removes the caption. */
    public record CaptionRequest(@Size(max = MediaService.CAPTION_MAX, message = "Use at most 140 characters.")
                                 String caption) {
    }
}
