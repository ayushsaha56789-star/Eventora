package com.eventora.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A vendor can never hold two CONFIRMED bookings that overlap: the services refuse it, concurrent
 * confirmations are serialised, and the database's exclusion constraint is the last line of defence.
 */
class BookingConflictIntegrationTest extends BookingTestSupport {

    private static final String LAWN = "Evening Lawn (5 hours)";

    @Autowired
    private DataSource dataSource;

    /** Two customers whose requests for the same lawn on {@code date} overlap; both accepted by the venue. */
    private long[] twoAcceptedOverlapping(LocalDate date) throws Exception {
        String banyan = vendor(BANYAN_LOGIN);
        long lawn = packageId(BANYAN, LAWN);
        String first = customer();
        String second = customer();
        long a = request(first, createEvent(first, date, 120), BANYAN, lawn, "17:00", "22:00");
        long b = request(second, createEvent(second, date, 150), BANYAN, lawn, "18:00", "23:00");
        postEmpty("/api/bookings/" + a + "/accept", banyan).andExpect(status().isOk());
        postEmpty("/api/bookings/" + b + "/accept", banyan).andExpect(status().isOk());
        return new long[] {a, b};
    }

    @Test
    void theSecondOverlappingConfirmationIsRefused() throws Exception {
        LocalDate date = nextDate();
        long[] ids = twoAcceptedOverlapping(date);
        String banyan = vendor(BANYAN_LOGIN);

        postEmpty("/api/bookings/" + ids[0] + "/confirm", banyan)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("CONFIRMED"));
        postEmpty("/api/bookings/" + ids[1] + "/confirm", banyan)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("BOOKING_CONFLICT"));
        getAs("/api/bookings/" + ids[1], banyan)
                .andExpect(jsonPath("$.data.booking.status").value("ACCEPTED"));

        // New overlapping requests are refused straight away; an adjacent slot is fine.
        String third = customer();
        long event = createEvent(third, date, 100);
        requestCall(third, event, BANYAN, packageId(BANYAN, LAWN), "21:00", "23:00")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("BOOKING_CONFLICT"));
        long adjacent = request(third, event, BANYAN, packageId(BANYAN, LAWN), "12:00", "17:00");
        postEmpty("/api/bookings/" + adjacent + "/accept", banyan).andExpect(status().isOk());
        postEmpty("/api/bookings/" + adjacent + "/confirm", banyan)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("CONFIRMED"));

        // The public calendar shows both confirmed slots and nothing about the customers.
        mvcGetAvailability(date)
                .andExpect(jsonPath("$.data.days[0].date").value(date.toString()))
                .andExpect(jsonPath("$.data.days[0].booked[*].allDay", contains(false, false)))
                .andExpect(jsonPath("$.data.days[0].booked[0].customer").doesNotExist());
    }

    @Test
    void concurrentConfirmationsLetExactlyOneThrough() throws Exception {
        long[] ids = twoAcceptedOverlapping(nextDate());
        String banyan = vendor(BANYAN_LOGIN);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (long id : ids) {
                Callable<Integer> confirm = () -> {
                    start.await();
                    return postEmpty("/api/bookings/" + id + "/confirm", banyan)
                            .andReturn().getResponse().getStatus();
                };
                results.add(pool.submit(confirm));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> result : results) {
                statuses.add(result.get(30, TimeUnit.SECONDS));
            }
            assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        } finally {
            pool.shutdownNow();
        }
        long confirmed = new JdbcTemplate(dataSource).queryForObject(
                "select count(*) from bookings where id in (?, ?) and status = 'CONFIRMED'", Long.class, ids[0], ids[1]);
        assertThat(confirmed).isEqualTo(1);
    }

    @Test
    void theDatabaseRefusesOverlapsThatBypassTheServices() throws Exception {
        long[] ids = twoAcceptedOverlapping(nextDate());
        postEmpty("/api/bookings/" + ids[0] + "/confirm", vendor(BANYAN_LOGIN)).andExpect(status().isOk());

        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        DataIntegrityViolationException refused = catchThrowableOfType(DataIntegrityViolationException.class,
                () -> jdbc.update("update bookings set status = 'CONFIRMED' where id = ?", ids[1]));
        assertThat(refused).isNotNull();
        // GlobalExceptionHandler maps this constraint name (and SQLSTATE 23P01) to BOOKING_CONFLICT.
        assertThat(refused.getMostSpecificCause().getMessage()).contains("\"ex_bookings_vendor_slot\"");
        assertThat(jdbc.queryForObject("select status from bookings where id = ?", String.class, ids[1]))
                .isEqualTo("ACCEPTED");
    }

    private org.springframework.test.web.servlet.ResultActions mvcGetAvailability(LocalDate date) throws Exception {
        return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get("/api/vendors/" + BANYAN + "/availability")
                        .param("from", date.toString()).param("to", date.toString()))
                .andExpect(status().isOk());
    }
}
