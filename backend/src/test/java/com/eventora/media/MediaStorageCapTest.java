package com.eventora.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.eventora.common.exception.ApiException;
import com.eventora.config.MediaProperties;
import com.eventora.vendor.StudioAccess;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VerificationStatus;
import java.io.IOException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

/**
 * The cap on all photos together (eventora.media.max-total-mb), which keeps photos inside a free
 * database plan, and the smaller pool for vendors still waiting for approval
 * (eventora.media.waiting-max-total-mb). Checked without a database: filling 300 MB in a test
 * would take too long.
 */
class MediaStorageCapTest {

    private static final long ONE_MB = 1024L * 1024L;

    private final StudioAccess studio = mock(StudioAccess.class);
    private final VendorMediaRepository media = mock(VendorMediaRepository.class);
    private final MediaStorage storage = mock(MediaStorage.class);
    private final VendorProfileRepository vendorProfiles = mock(VendorProfileRepository.class);
    /** 2 MB in all, of which vendors still waiting for approval may use 1 MB. */
    private final MediaService service =
            new MediaService(studio, media, storage, vendorProfiles, new MediaProperties(2, 1));
    private final VendorProfile vendor = mock(VendorProfile.class);
    private MockMultipartFile photo;
    private int cleanedSize;

    @BeforeEach
    void setUp() throws IOException {
        when(vendor.getId()).thenReturn(7L);
        when(vendor.getVerificationStatus()).thenReturn(VerificationStatus.APPROVED);
        when(studio.lockedVendor(1L)).thenReturn(vendor);
        when(media.countByVendorProfileId(7L)).thenReturn(3L);
        when(media.findGallery(7L)).thenReturn(List.of());
        when(media.save(any(VendorMedia.class))).thenAnswer(call -> call.getArgument(0));
        when(storage.store(any())).thenReturn("key-1");
        byte[] png = ImageFilesTest.png(8, 8);
        photo = new MockMultipartFile("file", "a.png", "image/png", png);
        cleanedSize = ImageFiles.clean(png).bytes().length;
    }

    @Test
    void refusesAPhotoThatWouldGoPastTheCap() {
        when(media.totalBytes()).thenReturn(2 * ONE_MB - cleanedSize + 1);

        assertThatThrownBy(() -> service.upload(1L, photo, null))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("MEDIA_STORAGE_FULL");
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                });
        verifyNoInteractions(storage);
    }

    @Test
    void storesAPhotoThatFillsTheCapExactly() {
        when(media.totalBytes()).thenReturn(2 * ONE_MB - cleanedSize);

        MediaDtos.VendorMediaDto saved = service.upload(1L, photo, "Cover");

        assertThat(saved.cover()).isTrue();
        assertThat(saved.sizeBytes()).isEqualTo(cleanedSize);
        verify(storage).store(any());
    }

    @Test
    void anApprovedVendorIsNotHeldUpWhenTheWaitingPoolIsFull() {
        when(media.totalBytes()).thenReturn(ONE_MB);
        when(media.waitingBytes()).thenReturn(ONE_MB);

        service.upload(1L, photo, null);

        verify(storage).store(any());
    }

    @Test
    void aVendorStillWaitingCannotGoPastTheWaitingPool() {
        when(vendor.getVerificationStatus()).thenReturn(VerificationStatus.PENDING);
        when(media.countByVendorProfileId(7L)).thenReturn(0L);
        when(media.totalBytes()).thenReturn(ONE_MB);
        when(media.waitingBytes()).thenReturn(ONE_MB - cleanedSize + 1);

        assertThatThrownBy(() -> service.upload(1L, photo, null))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("MEDIA_WAITING_STORAGE_FULL");
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                });
        verifyNoInteractions(storage);
    }

    @Test
    void aVendorStillWaitingMayFillTheWaitingPoolExactly() {
        when(vendor.getVerificationStatus()).thenReturn(VerificationStatus.PENDING);
        when(media.countByVendorProfileId(7L)).thenReturn(2L);
        when(media.totalBytes()).thenReturn(ONE_MB);
        when(media.waitingBytes()).thenReturn(ONE_MB - cleanedSize);

        service.upload(1L, photo, null);

        verify(storage).store(any());
    }

    @Test
    void aRejectedOrSuspendedVendorCannotAddPhotos() {
        when(media.totalBytes()).thenReturn(0L);
        when(media.waitingBytes()).thenReturn(0L);
        for (VerificationStatus status : List.of(VerificationStatus.REJECTED, VerificationStatus.SUSPENDED)) {
            when(vendor.getVerificationStatus()).thenReturn(status);

            assertThatThrownBy(() -> service.upload(1L, photo, null))
                    .isInstanceOfSatisfying(ApiException.class, e -> {
                        assertThat(e.getCode()).isEqualTo("MEDIA_NOT_ALLOWED");
                        assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    });
        }
        verifyNoInteractions(storage);
    }

    @Test
    void theWaitingPoolNeverExceedsTheTotalAndDefaultsTo50Mb() {
        assertThat(new MediaProperties(2, 10).waitingMaxTotalMb()).isEqualTo(2);
        assertThat(new MediaProperties(0, 0).maxTotalMb()).isEqualTo(300);
        assertThat(new MediaProperties(0, 0).waitingMaxTotalMb()).isEqualTo(50);
        assertThat(new MediaProperties(20, 0).waitingMaxTotalMb()).isEqualTo(20);
    }
}
