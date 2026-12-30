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
import java.io.IOException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

/**
 * The cap on all photos together (eventora.media.max-total-mb), which keeps photos inside a free
 * database plan. Checked without a database: filling 300 MB in a test would take too long.
 */
class MediaStorageCapTest {

    private static final long ONE_MB = 1024L * 1024L;

    private final StudioAccess studio = mock(StudioAccess.class);
    private final VendorMediaRepository media = mock(VendorMediaRepository.class);
    private final MediaStorage storage = mock(MediaStorage.class);
    private final VendorProfileRepository vendorProfiles = mock(VendorProfileRepository.class);
    private final MediaService service =
            new MediaService(studio, media, storage, vendorProfiles, new MediaProperties(1));
    private MockMultipartFile photo;
    private int cleanedSize;

    @BeforeEach
    void setUp() throws IOException {
        VendorProfile vendor = mock(VendorProfile.class);
        when(vendor.getId()).thenReturn(7L);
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
        when(media.totalBytes()).thenReturn(ONE_MB - cleanedSize + 1);

        assertThatThrownBy(() -> service.upload(1L, photo, null))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("MEDIA_STORAGE_FULL");
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                });
        verifyNoInteractions(storage);
    }

    @Test
    void storesAPhotoThatFillsTheCapExactly() {
        when(media.totalBytes()).thenReturn(ONE_MB - cleanedSize);

        MediaDtos.VendorMediaDto saved = service.upload(1L, photo, "Cover");

        assertThat(saved.cover()).isTrue();
        assertThat(saved.sizeBytes()).isEqualTo(cleanedSize);
        verify(storage).store(any());
    }
}
