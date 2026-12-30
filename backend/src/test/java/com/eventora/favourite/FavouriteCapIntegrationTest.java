package com.eventora.favourite;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.eventora.support.AdvisoryLocks;
import com.eventora.support.IntegrationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The cap of {@link FavouriteService#MAX_FAVOURITES} saved vendors holds when one account sends
 * many saves at once: each save waits for the customer's lock before it counts (B7 security review).
 */
class FavouriteCapIntegrationTest extends IntegrationTest {

    private static final int SPACE = FavouriteRepository.USER_LOCK_SPACE;
    private static final String SAFFRON = "saffron-table-catering-mumbai";
    private static final String MARIGOLD = "marigold-moments-decor-pune";

    @Autowired
    private DataSource dataSource;

    @Autowired
    private JdbcTemplate jdbc;

    private record Account(String auth, long id) {}

    private Account account() throws Exception {
        String email = uniqueEmail("favcap");
        String auth = bearer(registerCustomer(email));
        return new Account(auth, jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email));
    }

    private long saved(long user) {
        return jdbc.queryForObject("SELECT count(*) FROM favourites WHERE user_id = ?", Long.class, user);
    }

    private int save(Account account, String slug) throws Exception {
        return mvc.perform(put("/api/favourites/" + slug).header(HttpHeaders.AUTHORIZATION, account.auth()))
                .andReturn().getResponse().getStatus();
    }

    @Test
    void aSaveWaitsForTheCustomersLockBeforeItCounts() throws Exception {
        Account customer = account();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        try (AdvisoryLocks.Held held = AdvisoryLocks.hold(dataSource, SPACE, customer.id())) {
            Future<Integer> save = pool.submit(() -> save(customer, SAFFRON));

            assertThat(AdvisoryLocks.awaitWaiter(jdbc, SPACE, customer.id())).isTrue();
            assertThat(save).isNotDone();
            assertThat(saved(customer.id())).isZero();

            held.release();
            assertThat(save.get(30, SECONDS)).isEqualTo(200);
        } finally {
            pool.shutdownNow();
        }
        assertThat(saved(customer.id())).isEqualTo(1);
    }

    @Test
    void parallelSavesStillWorkAndKeepOneRowPerVendor() throws Exception {
        Account customer = account();
        List<String> slugs = List.of(SAFFRON, MARIGOLD, SAFFRON, MARIGOLD, SAFFRON, MARIGOLD);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(slugs.size());
        List<Integer> statuses = new ArrayList<>();
        try {
            List<Future<Integer>> futures = new ArrayList<>();
            for (String slug : slugs) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return save(customer, slug);
                }));
            }
            start.countDown();
            for (Future<Integer> future : futures) {
                statuses.add(future.get(60, SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(statuses).containsOnly(200);
        assertThat(saved(customer.id())).isEqualTo(2);
    }
}
