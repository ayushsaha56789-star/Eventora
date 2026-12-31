package com.eventora.media;

import com.eventora.common.exception.ApiException;
import com.eventora.common.validation.PlainText;
import com.eventora.config.MediaProperties;
import com.eventora.media.MediaDtos.VendorMediaDto;
import com.eventora.vendor.StudioAccess;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * A vendor's photo gallery (docs/PHASE5_API.md, section 2). Photos are checked by their content,
 * stripped of metadata ({@link ImageFiles}) and kept in the database ({@link MediaStorage}). The
 * cover is also copied to the vendor's {@code coverImageUrl} for vendor cards.
 *
 * <p>Approved vendors may have {@value #MAX_PHOTOS} photos; vendors still waiting for approval
 * {@value #MAX_PHOTOS_WAITING}, from a smaller shared pool (see {@link MediaProperties}). Rejected
 * and suspended vendors can't add photos; they can still change and delete the ones they have.
 */
@Service
@RequiredArgsConstructor
public class MediaService {

    static final int MAX_PHOTOS = 24;
    /** Photos a vendor may have before an admin approves the business. */
    static final int MAX_PHOTOS_WAITING = 3;
    static final int MAX_BYTES = 5 * 1024 * 1024;
    static final int CAPTION_MAX = 140;

    /** The order of the gallery: the cover first, then newest first. */
    private static final Comparator<VendorMedia> GALLERY_ORDER = Comparator
            .comparing(VendorMedia::isCover).reversed()
            .thenComparing(VendorMedia::getCreatedAt, Comparator.reverseOrder())
            .thenComparing(VendorMedia::getId, Comparator.reverseOrder());

    private final StudioAccess studio;
    private final VendorMediaRepository media;
    private final MediaStorage storage;
    private final VendorProfileRepository vendorProfiles;
    private final MediaProperties properties;

    /** A photo to serve: its type, its ETag (the SHA-256 of its bytes) and where its bytes are. */
    public record Served(String contentType, String sha256, String storageKey) {
    }

    @Transactional(readOnly = true)
    public List<VendorMediaDto> list(Long userId) {
        return media.findGallery(studio.vendorId(userId)).stream().map(VendorMediaDto::from).toList();
    }

    @Transactional
    public VendorMediaDto upload(Long userId, MultipartFile file, String caption) {
        String text = caption(caption);
        ImageFiles.Cleaned image = clean(read(file));
        VendorProfile vendor = studio.lockedVendor(userId);
        Long vendorId = vendor.getId();
        boolean waiting = switch (vendor.getVerificationStatus()) {
            case APPROVED -> false;
            case PENDING -> true;
            // Their photos stay up for an admin to see, but no new ones are taken, so a vendor who
            // was turned down or suspended can't keep filling the database.
            case REJECTED, SUSPENDED -> throw ApiException.conflict("MEDIA_NOT_ALLOWED",
                    "You can't add photos while your business is rejected or suspended. "
                            + "You can still change or delete the photos you have.");
        };
        long count = media.countByVendorProfileId(vendorId);
        if (count >= MAX_PHOTOS) {
            throw ApiException.conflict("MEDIA_LIMIT",
                    "You already have the most photos allowed (" + MAX_PHOTOS + "). Delete one to add another.");
        }
        if (waiting && count >= MAX_PHOTOS_WAITING) {
            throw ApiException.conflict("MEDIA_LIMIT_UNTIL_APPROVED",
                    "Until an admin approves your business, you can add up to " + MAX_PHOTOS_WAITING
                            + " photos. After that you can have up to " + MAX_PHOTOS + ".");
        }
        int size = image.bytes().length;
        if (media.totalBytes() + size > properties.maxTotalBytes()) {
            throw ApiException.conflict("MEDIA_STORAGE_FULL",
                    "Photo storage on this server is full, so no more photos can be added for now.");
        }
        // Registering is free: photos from vendors still waiting for approval share a smaller
        // pool, so new accounts can't use up the space approved vendors need.
        if (waiting && media.waitingBytes() + size > properties.waitingMaxTotalBytes()) {
            throw ApiException.conflict("MEDIA_WAITING_STORAGE_FULL",
                    "The photo space for businesses still waiting for approval is full right now. "
                            + "You can add photos once an admin approves your business.");
        }
        boolean cover = media.findGallery(vendorId).stream().noneMatch(VendorMedia::isCover);
        String key = storage.store(image.bytes());
        VendorMedia saved = media.save(new VendorMedia(vendorId, key, image, sha256(image.bytes()), text, cover));
        if (cover) {
            vendorProfiles.updateCoverImageUrl(vendorId, saved.url());
        }
        return VendorMediaDto.from(saved);
    }

    @Transactional
    public VendorMediaDto setCaption(Long userId, Long id, String caption) {
        VendorMedia photo = media.findByIdAndVendorProfileId(id, studio.vendorId(userId))
                .orElseThrow(() -> ApiException.notFound("Photo"));
        photo.setCaption(caption(caption));
        return VendorMediaDto.from(photo);
    }

    /** Makes the photo the cover and returns the gallery in its new order. */
    @Transactional
    public List<VendorMediaDto> setCover(Long userId, Long id) {
        Long vendorId = studio.lockedVendor(userId).getId();
        List<VendorMedia> gallery = media.findGallery(vendorId);
        VendorMedia chosen = gallery.stream().filter(m -> m.getId().equals(id)).findFirst()
                .orElseThrow(() -> ApiException.notFound("Photo"));
        if (!chosen.isCover()) {
            // One cover a vendor (a unique index): clear the old one first.
            gallery.stream().filter(VendorMedia::isCover).forEach(m -> m.setCover(false));
            media.flush();
            chosen.setCover(true);
            media.flush();
            vendorProfiles.updateCoverImageUrl(vendorId, chosen.url());
        }
        return gallery.stream().sorted(GALLERY_ORDER).map(VendorMediaDto::from).toList();
    }

    /** Deletes the photo; if it was the cover, the newest remaining photo becomes the cover. */
    @Transactional
    public void delete(Long userId, Long id) {
        Long vendorId = studio.lockedVendor(userId).getId();
        VendorMedia photo = media.findByIdAndVendorProfileId(id, vendorId)
                .orElseThrow(() -> ApiException.notFound("Photo"));
        media.delete(photo);
        media.flush();
        storage.delete(photo.getStorageKey());
        if (photo.isCover()) {
            Optional<VendorMedia> next = media.findGallery(vendorId).stream().findFirst();
            next.ifPresent(m -> m.setCover(true));
            media.flush();
            vendorProfiles.updateCoverImageUrl(vendorId, next.map(VendorMedia::url).orElse(null));
        }
    }

    /** What {@code GET /api/media/{id}} needs before reading the bytes. Anyone may view a photo. */
    @Transactional(readOnly = true)
    public Served find(Long id) {
        VendorMedia photo = media.findById(id).orElseThrow(() -> ApiException.notFound("Photo"));
        return new Served(photo.getContentType(), photo.getSha256(), photo.getStorageKey());
    }

    @Transactional(readOnly = true)
    public byte[] bytes(Served photo) {
        return storage.read(photo.storageKey()).orElseThrow(() -> ApiException.notFound("Photo"));
    }

    // ---- checks ----

    private static String caption(String caption) {
        if (caption == null || caption.isBlank()) {
            return null;
        }
        String trimmed = caption.strip();
        if (trimmed.length() > CAPTION_MAX) {
            throw ApiException.invalidFields(Map.of("caption", "Use at most " + CAPTION_MAX + " characters."));
        }
        if (!PlainText.Validator.isPlain(trimmed, false)) {
            throw ApiException.invalidFields(Map.of("caption", PlainText.MESSAGE));
        }
        return trimmed;
    }

    private static byte[] read(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.invalidFields(Map.of("file", "Choose a photo to upload."));
        }
        if (file.getSize() > MAX_BYTES) {
            throw tooLarge();
        }
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UPLOAD_FAILED", "The photo didn't arrive completely. Try again.");
        }
    }

    private static ImageFiles.Cleaned clean(byte[] bytes) {
        if (ImageFiles.sniff(bytes) == null) {
            throw unsupported();
        }
        ImageFiles.Cleaned image;
        try {
            image = ImageFiles.clean(bytes);
        } catch (ImageFiles.MalformedImageException e) {
            throw unsupported();
        }
        if (!ImageFiles.withinPixelLimits(image)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "IMAGE_TOO_LARGE",
                    "That photo has too many pixels. Photos can be up to 12,000 pixels a side and 64 megapixels.");
        }
        if (image.bytes().length > MAX_BYTES) {
            throw tooLarge();
        }
        return image;
    }

    static ApiException tooLarge() {
        return new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "That file is too big. Photos can be up to 5 MB.");
    }

    private static ApiException unsupported() {
        return new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_MEDIA_TYPE",
                "Upload a JPEG, PNG or WebP photo. The file's content is checked, not its name.");
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }
}
