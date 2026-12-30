package com.eventora.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.common.exception.ApiException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletResponse;

/** Photo uploads at the same time (B7 memory check). */
class PhotoUploadGateTest {

    private final CountDownLatch finish = new CountDownLatch(1);
    private final List<CompletableFuture<String>> running = new ArrayList<>();

    @AfterEach
    void letEverythingFinish() {
        finish.countDown();
        running.forEach(CompletableFuture::join);
    }

    /** Starts an upload for {@code userId} that holds its place until {@link #finish}, and waits until it has one. */
    private void hold(PhotoUploadGate gate, long userId) throws InterruptedException {
        CountDownLatch started = new CountDownLatch(1);
        running.add(CompletableFuture.supplyAsync(() -> gate.run(userId, new MockHttpServletResponse(), () -> {
            started.countDown();
            await(finish);
            return "saved";
        })));
        assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    @Test
    void aVendorUploadsOnePhotoAtATime() throws Exception {
        PhotoUploadGate gate = new PhotoUploadGate(3, Duration.ZERO);
        hold(gate, 7L);
        MockHttpServletResponse second = new MockHttpServletResponse();

        assertThatThrownBy(() -> gate.run(7L, second, () -> "saved"))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                    assertThat(e.getCode()).isEqualTo("UPLOAD_IN_PROGRESS");
                });
        assertThat(second.getHeader("Retry-After")).isEqualTo("5");
        assertThat(gate.run(8L, new MockHttpServletResponse(), () -> "saved")).isEqualTo("saved");
    }

    @Test
    void theServerTakesOnlyAFewAtOnce() throws Exception {
        PhotoUploadGate gate = new PhotoUploadGate(PhotoUploadGate.MAX_AT_ONCE, Duration.ofMillis(50));
        for (long user = 1; user <= PhotoUploadGate.MAX_AT_ONCE; user++) {
            hold(gate, user);
        }
        MockHttpServletResponse busy = new MockHttpServletResponse();

        assertThatThrownBy(() -> gate.run(99L, busy, () -> "saved"))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getCode()).isEqualTo("UPLOADS_BUSY");
                });
        assertThat(busy.getHeader("Retry-After")).isEqualTo("5");

        finish.countDown();
        running.forEach(CompletableFuture::join);
        // Refused, not left half-counted: the same vendor can try again at once.
        assertThat(gate.run(99L, new MockHttpServletResponse(), () -> "saved")).isEqualTo("saved");
    }

    @Test
    void anUploadWaitsBrieflyForAPlace() throws Exception {
        PhotoUploadGate gate = new PhotoUploadGate(1, Duration.ofSeconds(5));
        hold(gate, 1L);
        CompletableFuture<String> waiting = CompletableFuture.supplyAsync(
                () -> gate.run(2L, new MockHttpServletResponse(), () -> "saved"));
        Thread.sleep(100);
        assertThat(waiting).isNotDone();

        finish.countDown();
        assertThat(waiting.get(5, TimeUnit.SECONDS)).isEqualTo("saved");
    }

    @Test
    void aFailedUploadGivesItsPlaceBack() {
        PhotoUploadGate gate = new PhotoUploadGate(1, Duration.ZERO);

        assertThatThrownBy(() -> gate.run(1L, new MockHttpServletResponse(), () -> {
            throw ApiException.conflict("MEDIA_LIMIT", "Full.");
        })).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getCode()).isEqualTo("MEDIA_LIMIT"));

        assertThat(gate.run(1L, new MockHttpServletResponse(), () -> "saved")).isEqualTo("saved");
    }
}
