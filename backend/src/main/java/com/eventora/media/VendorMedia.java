package com.eventora.media;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One photo in a vendor's gallery. The bytes are in {@link MediaStorage} under {@link #storageKey}. */
@Getter
@Entity
@Table(name = "vendor_media")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VendorMedia extends BaseEntity {

    @Column(name = "vendor_profile_id", nullable = false, updatable = false)
    private Long vendorProfileId;

    @Column(name = "storage_key", nullable = false, updatable = false, length = 64)
    private String storageKey;

    @Column(name = "content_type", nullable = false, updatable = false, length = 20)
    private String contentType;

    @Column(name = "size_bytes", nullable = false, updatable = false)
    private int sizeBytes;

    @Column(updatable = false)
    private Integer width;

    @Column(updatable = false)
    private Integer height;

    @Column(nullable = false, updatable = false, length = 64)
    private String sha256;

    @Setter
    @Column(length = 140)
    private String caption;

    @Setter
    @Column(name = "is_cover", nullable = false)
    private boolean cover;

    VendorMedia(Long vendorProfileId, String storageKey, ImageFiles.Cleaned image, String sha256, String caption,
                boolean cover) {
        this.vendorProfileId = vendorProfileId;
        this.storageKey = storageKey;
        this.contentType = image.contentType();
        this.sizeBytes = image.bytes().length;
        this.width = image.width();
        this.height = image.height();
        this.sha256 = sha256;
        this.caption = caption;
        this.cover = cover;
    }

    /** Where the photo is served, relative to the site (same origin as the API). */
    public String url() {
        return "/api/media/" + getId();
    }
}
