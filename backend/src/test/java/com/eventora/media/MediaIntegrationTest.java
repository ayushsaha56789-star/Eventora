package com.eventora.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.validation.PlainText;
import com.eventora.vendor.StudioTestSupport;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;

/** The vendor's photo gallery: checked by content, cleaned of metadata, kept in the database. */
class MediaIntegrationTest extends StudioTestSupport {

    private static final String LOCATION = "GPS-18.5204N-73.8567E";

    @Autowired
    private VendorMediaRepository media;

    @Test
    void uploadsAPhotoWithoutItsLocationAndServesItToAnyone() throws Exception {
        NewVendor vendor = newVendor("photographers");
        byte[] fromPhone = ImageFilesTest.jpegWithMetadata(40, 20, LOCATION);

        String body = upload(vendor.auth(), "IMG_2041.JPG", fromPhone, "  Stage at night  ")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Photo added."))
                .andExpect(jsonPath("$.data.caption").value("Stage at night"))
                .andExpect(jsonPath("$.data.cover").value(true))
                // Turned upright from the EXIF orientation, which is kept.
                .andExpect(jsonPath("$.data.width").value(20))
                .andExpect(jsonPath("$.data.height").value(40))
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(body, "$.data.id")).longValue();
        String url = JsonPath.read(body, "$.data.url");
        assertThat(url).isEqualTo("/api/media/" + id);

        // Anyone can fetch it, without signing in; the location is gone.
        ResultActions served = mvc.perform(get(url))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/jpeg"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("max-age=31536000")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("eventora-photo-" + id + ".jpg")));
        byte[] bytes = served.andReturn().getResponse().getContentAsByteArray();
        String etag = served.andReturn().getResponse().getHeader(HttpHeaders.ETAG);
        String text = new String(bytes, StandardCharsets.ISO_8859_1);
        assertThat(text).doesNotContain(LOCATION).doesNotContain("COMMENT-SECRET").doesNotContain("MOTION-VIDEO");
        assertThat(bytes.length).isEqualTo(JsonPath.<Integer>read(body, "$.data.sizeBytes"));
        assertThat(etag).matches("\"[0-9a-f]{64}\"");

        // A browser that already has it gets 304, weak tag or not.
        mvc.perform(get(url).header(HttpHeaders.IF_NONE_MATCH, etag)).andExpect(status().isNotModified());
        mvc.perform(get(url).header(HttpHeaders.IF_NONE_MATCH, "W/" + etag)).andExpect(status().isNotModified());
        mvc.perform(get(url).header(HttpHeaders.IF_NONE_MATCH, "\"other\"")).andExpect(status().isOk());

        // The first photo is the cover, on the public profile too.
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.coverImageUrl").value(url));
        mvc.perform(get("/api/media/999999999")).andExpect(status().isNotFound());
    }

    @Test
    void checksTheFileItselfNotItsName() throws Exception {
        NewVendor vendor = newVendor("photographers");
        byte[] program = new byte[2048];
        program[0] = 'M';
        program[1] = 'Z';
        upload(vendor.auth(), "holiday.jpg", program, null)
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.error.code").value("UNSUPPORTED_MEDIA_TYPE"));

        // Starts like a JPEG but is not one.
        byte[] broken = Arrays.copyOf(ImageFilesTest.jpeg(40, 20), 30);
        upload(vendor.auth(), "photo.jpg", broken, null)
                .andExpect(status().isUnsupportedMediaType());

        byte[] huge = Arrays.copyOf(ImageFilesTest.jpeg(40, 20), MediaService.MAX_BYTES + 1);
        upload(vendor.auth(), "huge.jpg", huge, null)
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.error.code").value("FILE_TOO_LARGE"));

        upload(vendor.auth(), "empty.png", new byte[0], null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.file").isString());
        upload(vendor.auth(), "photo.png", ImageFilesTest.png(8, 8), "x".repeat(MediaService.CAPTION_MAX + 1))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.caption").isString());

        // Only vendors have galleries.
        upload(customer(), "photo.png", ImageFilesTest.png(8, 8), null).andExpect(status().isForbidden());
        getAs("/api/vendors/me/media", vendor.auth()).andExpect(jsonPath("$.data.length()").value(0));
    }

    @Test
    void movesTheCoverAndPicksANewOneWhenTheCoverIsDeleted() throws Exception {
        NewVendor vendor = newVendor("decorators");
        long first = id(upload(vendor.auth(), "a.png", ImageFilesTest.png(8, 8), null).andExpect(status().isCreated()));
        long second = id(upload(vendor.auth(), "b.png", ImageFilesTest.png(9, 9), "Mandap")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.cover").value(false)));

        getAs("/api/vendors/me/media", vendor.auth())
                .andExpect(jsonPath("$.data[0].id").value((int) first))
                .andExpect(jsonPath("$.data[1].id").value((int) second));

        postEmpty("/api/vendors/me/media/" + second + "/cover", vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value((int) second))
                .andExpect(jsonPath("$.data[0].cover").value(true))
                .andExpect(jsonPath("$.data[1].cover").value(false));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.coverImageUrl").value("/api/media/" + second));

        // Captions can be changed or removed.
        mvc.perform(patch("/api/vendors/me/media/" + first).header(HttpHeaders.AUTHORIZATION, vendor.auth())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"caption\":\"Entrance\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.caption").value("Entrance"));

        // Someone else's photo is not found.
        String other = vendor(MARIGOLD_LOGIN);
        deleteAs("/api/vendors/me/media/" + second, other).andExpect(status().isNotFound());
        postEmpty("/api/vendors/me/media/" + second + "/cover", other).andExpect(status().isNotFound());

        deleteAs("/api/vendors/me/media/" + second, vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Photo deleted."));
        mvc.perform(get("/api/media/" + second)).andExpect(status().isNotFound());
        getAs("/api/vendors/me/media", vendor.auth())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].cover").value(true));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.coverImageUrl").value("/api/media/" + first));

        deleteAs("/api/vendors/me/media/" + first, vendor.auth()).andExpect(status().isOk());
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.coverImageUrl").doesNotExist());
        Integer blobs = jdbc().queryForObject(
                "select count(*) from vendor_media where vendor_profile_id = ?", Integer.class, vendor.id());
        assertThat(blobs).isZero();
    }

    @Test
    void captionsRefuseHiddenCharactersWhenAddedOrChanged() throws Exception {
        NewVendor vendor = newVendor("photographers");

        upload(vendor.auth(), "photo.png", ImageFilesTest.png(8, 8), "Stage ‮thgin ta")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.caption").value(PlainText.MESSAGE));
        upload(vendor.auth(), "photo.png", ImageFilesTest.png(8, 8), "Stage\nat night")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.caption").value(PlainText.MESSAGE));
        getAs("/api/vendors/me/media", vendor.auth()).andExpect(jsonPath("$.data.length()").value(0));

        String body = upload(vendor.auth(), "photo.png", ImageFilesTest.png(8, 8), "मंच at night")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.caption").value("मंच at night"))
                .andReturn().getResponse().getContentAsString();
        long photo = ((Number) JsonPath.read(body, "$.data.id")).longValue();
        mvc.perform(patch("/api/vendors/me/media/" + photo).header(HttpHeaders.AUTHORIZATION, vendor.auth())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"caption\":\"Entrance\\u2066\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.caption").value(PlainText.MESSAGE));
        getAs("/api/vendors/me/media", vendor.auth())
                .andExpect(jsonPath("$.data[0].caption").value("मंच at night"));
    }

    @Test
    void keepsAtMostTwentyFourPhotos() throws Exception {
        NewVendor vendor = newVendor("photographers");
        for (int i = 0; i < MediaService.MAX_PHOTOS; i++) {
            upload(vendor.auth(), "p" + i + ".png", ImageFilesTest.png(4 + i, 4), null).andExpect(status().isCreated());
        }
        upload(vendor.auth(), "one-more.png", ImageFilesTest.png(4, 4), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MEDIA_LIMIT"));
    }

    @Test
    void aVendorWaitingForApprovalMayAddThreePhotosAndMoreOnceApproved() throws Exception {
        NewVendor vendor = newVendor("photographers");
        jdbc().update("update vendor_profiles set verification_status = 'PENDING', verified_at = null where id = ?",
                vendor.id());
        for (int i = 0; i < MediaService.MAX_PHOTOS_WAITING; i++) {
            upload(vendor.auth(), "p" + i + ".png", ImageFilesTest.png(4 + i, 4), null).andExpect(status().isCreated());
        }
        upload(vendor.auth(), "one-more.png", ImageFilesTest.png(4, 4), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MEDIA_LIMIT_UNTIL_APPROVED"))
                .andExpect(jsonPath("$.error.message").value(containsString("up to 3 photos")));

        jdbc().update("update vendor_profiles set verification_status = 'APPROVED', verified_at = now() where id = ?",
                vendor.id());
        upload(vendor.auth(), "one-more.png", ImageFilesTest.png(4, 4), null).andExpect(status().isCreated());
    }

    @Test
    void aVendorWhoWasApprovedAndIsNowSuspendedDoesNotFillTheWaitingPool() throws Exception {
        NewVendor vendor = newVendor("photographers");
        long first = 0;
        for (int i = 0; i < MediaService.MAX_PHOTOS_WAITING + 2; i++) {
            long added = id(upload(vendor.auth(), "p" + i + ".png", ImageFilesTest.png(4 + i, 4), null)
                    .andExpect(status().isCreated()));
            first = i == 0 ? added : first;
        }
        long waiting = media.waitingBytes();

        // Suspended or rejected, the gallery stays but doesn't count as waiting, and no photo is added.
        for (String status : new String[] {"SUSPENDED", "REJECTED"}) {
            jdbc().update("update vendor_profiles set verification_status = ? where id = ?", status, vendor.id());
            assertThat(media.waitingBytes()).isEqualTo(waiting);
            upload(vendor.auth(), "one-more.png", ImageFilesTest.png(4, 4), null)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error.code").value("MEDIA_NOT_ALLOWED"));
        }
        // The photos they have can still be changed or deleted.
        mvc.perform(patch("/api/vendors/me/media/" + first).header(HttpHeaders.AUTHORIZATION, vendor.auth())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"caption\":\"Old work\"}"))
                .andExpect(status().isOk());
        deleteAs("/api/vendors/me/media/" + first, vendor.auth()).andExpect(status().isOk());

        // A vendor still waiting can add photos, and those do count.
        NewVendor newcomer = newVendor("decorators");
        jdbc().update("update vendor_profiles set verification_status = 'PENDING', verified_at = null where id = ?",
                newcomer.id());
        String body = upload(newcomer.auth(), "a.png", ImageFilesTest.png(8, 8), null)
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        assertThat(media.waitingBytes()).isEqualTo(waiting + JsonPath.<Integer>read(body, "$.data.sizeBytes"));

        // Reinstated, the vendor may add photos again.
        jdbc().update("update vendor_profiles set verification_status = 'APPROVED' where id = ?", vendor.id());
        upload(vendor.auth(), "back.png", ImageFilesTest.png(4, 4), null).andExpect(status().isCreated());
    }

    private ResultActions upload(String auth, String name, byte[] bytes, String caption) throws Exception {
        var call = multipart("/api/vendors/me/media")
                .file(new MockMultipartFile("file", name, "image/jpeg", bytes))
                .header(HttpHeaders.AUTHORIZATION, auth);
        if (caption != null) {
            call.param("caption", caption);
        }
        return mvc.perform(call);
    }
}
