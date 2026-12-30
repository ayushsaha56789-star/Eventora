package com.eventora.event;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.support.AdvisoryLocks;
import com.jayway.jsonpath.JsonPath;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;

/**
 * The cap of {@link EventService#MAX_EVENTS} events per account holds when one account sends many
 * creates at once: each create waits for the owner's lock before it counts (B7 security review).
 */
class EventCapIntegrationTest extends BookingTestSupport {

    private static final int SPACE = EventRepository.OWNER_LOCK_SPACE;

    @Autowired
    private DataSource dataSource;

    @Autowired
    private JdbcTemplate jdbc;

    private record Account(String auth, long id) {}

    private Account account() throws Exception {
        String email = uniqueEmail("cap");
        String auth = bearer(registerCustomer(email));
        return new Account(auth, jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email));
    }

    private long events(long owner) {
        return jdbc.queryForObject("SELECT count(*) FROM events WHERE owner_id = ?", Long.class, owner);
    }

    private static String event(String title) {
        return """
                {"title":"%s","eventType":"birthday","eventDate":"%s","city":"Pune"}
                """.formatted(title, today().plusDays(30));
    }

    @Test
    void aCreateWaitsForTheOwnersLockBeforeItCounts() throws Exception {
        Account owner = account();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        try (AdvisoryLocks.Held held = AdvisoryLocks.hold(dataSource, SPACE, owner.id())) {
            Future<Integer> create = pool.submit(() -> postJson("/api/events", owner.auth(), event("Waits"))
                    .andReturn().getResponse().getStatus());

            assertThat(AdvisoryLocks.awaitWaiter(jdbc, SPACE, owner.id())).isTrue();
            assertThat(create).isNotDone();
            assertThat(events(owner.id())).isZero();

            held.release();
            assertThat(create.get(30, SECONDS)).isEqualTo(201);
        } finally {
            pool.shutdownNow();
        }
        assertThat(events(owner.id())).isEqualTo(1);
    }

    @Test
    void parallelCreatesNeverGoPastTheCap() throws Exception {
        Account owner = account();
        for (int i = 1; i <= EventService.MAX_EVENTS - 2; i++) {
            postJson("/api/events", owner.auth(), event("Earlier " + i)).andExpect(status().isCreated());
        }

        int parallel = 6;
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(parallel);
        List<MockHttpServletResponse> responses = new ArrayList<>();
        try {
            List<Future<MockHttpServletResponse>> futures = new ArrayList<>();
            for (int i = 0; i < parallel; i++) {
                String title = "At once " + i;
                futures.add(pool.submit(() -> {
                    start.await();
                    return postJson("/api/events", owner.auth(), event(title)).andReturn().getResponse();
                }));
            }
            start.countDown();
            for (Future<MockHttpServletResponse> future : futures) {
                responses.add(future.get(60, SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(responses).filteredOn(r -> r.getStatus() == 201).hasSize(2);
        List<MockHttpServletResponse> refused = responses.stream().filter(r -> r.getStatus() != 201).toList();
        assertThat(refused).hasSize(parallel - 2);
        for (MockHttpServletResponse response : refused) {
            assertThat(response.getStatus()).isEqualTo(409);
            assertThat((String) JsonPath.read(response.getContentAsString(), "$.error.code")).isEqualTo("EVENTS_LIMIT");
        }
        assertThat(events(owner.id())).isEqualTo(EventService.MAX_EVENTS);
    }
}
