package com.eventora.geocoding;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.config.GeocodingProperties;
import com.eventora.geocoding.GeocodingQueue.Step;
import com.eventora.support.IntegrationTest;
import com.eventora.vendor.LocationQuery;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Function;
import jakarta.persistence.EntityManager;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * B5: the geocoding queue against a stand-in for Nominatim on this machine, with a clock the test
 * moves. Each test adds its own vendors and rolls them back afterwards. The application has geocoding
 * on too, so the vendor page shows what the queue found; the queue it runs itself is the test's own.
 */
@GeocodingOn
@Transactional
class GeocodingQueueIntegrationTest extends IntegrationTest {

    private static final String USER_AGENT = "Eventora-test/1.0 (tests)";

    @Autowired
    VendorGeocodingRepository vendors;

    @Autowired
    JsonMapper jsonMapper;

    @Autowired
    DataSource dataSource;

    @Autowired
    EntityManager entityManager;

    JdbcTemplate jdbc;
    HttpServer server;
    final List<Map<String, String>> requests = new CopyOnWriteArrayList<>();
    final List<String> userAgents = new CopyOnWriteArrayList<>();
    volatile Function<String, Reply> answer = q -> new Reply(200, "[]");
    final MovableClock clock = new MovableClock(Instant.parse("2026-12-28T10:00:00Z"));

    record Reply(int status, String body) {}

    @BeforeEach
    void setUp() throws IOException {
        jdbc = new JdbcTemplate(dataSource);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/search", exchange -> {
            Map<String, String> params = new LinkedHashMap<>();
            String raw = exchange.getRequestURI().getRawQuery();
            for (String pair : raw == null ? new String[0] : raw.split("&")) {
                String[] kv = pair.split("=", 2);
                params.put(kv[0], URLDecoder.decode(kv.length > 1 ? kv[1] : "", StandardCharsets.UTF_8));
            }
            requests.add(params);
            userAgents.add(exchange.getRequestHeaders().getFirst("User-Agent"));
            Reply reply = answer.apply(params.getOrDefault("q", ""));
            byte[] body = reply.body().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(reply.status(), body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    private GeocodingQueue queue(boolean enabled) {
        GeocodingProperties properties = new GeocodingProperties(enabled,
                URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/search"), USER_AGENT, "in",
                Duration.ofSeconds(1), Duration.ofSeconds(1), Duration.ofSeconds(5));
        return new GeocodingQueue(vendors, properties, new NominatimGeocoder(properties, jsonMapper), clock);
    }

    /** An approved vendor (or {@code status}) at this address; returns its id. */
    private long vendor(String address, String status, boolean demo) {
        String token = UUID.randomUUID().toString().substring(0, 8);
        Long userId = jdbc.queryForObject("""
                insert into users (email, password_hash, full_name, role, is_demo)
                values (?, 'not-a-login', 'Geocoding Test', 'VENDOR', ?) returning id""", Long.class,
                "geo-" + token + "@example.test", demo);
        return jdbc.queryForObject("""
                insert into vendor_profiles (user_id, primary_category_id, business_name, slug, city, address,
                    verification_status, is_demo)
                values (?, (select id from vendor_categories where code = 'caterers'), 'Geocoding Test', ?, 'Pune', ?, ?, ?)
                returning id""", Long.class, userId, "geo-test-" + token, address, status, demo);
    }

    private static String token() {
        return "T" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    private long asked(String token) {
        return requests.stream().filter(r -> r.getOrDefault("q", "").contains(token)).count();
    }

    /** Runs the queue, a second at a time, until it has nothing left to do. */
    private void drain(GeocodingQueue queue) {
        for (int i = 0; i < 2_000; i++) {
            clock.advance(Duration.ofSeconds(1));
            if (queue.tick() == Step.IDLE) {
                return;
            }
        }
        throw new AssertionError("The queue never ran out of work");
    }

    /** The vendor page, read afresh (the test changes rows with SQL, behind the entity manager's back). */
    private org.springframework.test.web.servlet.ResultActions page(String slug) throws Exception {
        entityManager.clear();
        return mvc.perform(get("/api/vendors/" + slug));
    }

    private Map<String, Object> row(long id) {
        return jdbc.queryForMap("""
                select latitude, longitude, geocode_query_hash, geocoded_at, address, city
                from vendor_profiles where id = ?""", id);
    }

    @Test
    void sendsAtMostOneRequestASecond() {
        vendor("1 First Road " + token(), "APPROVED", false);
        vendor("2 Second Road " + token(), "APPROVED", false);
        vendor("3 Third Road " + token(), "APPROVED", false);
        GeocodingQueue queue = queue(true);

        assertThat(queue.tick()).isIn(Step.NOT_FOUND, Step.FOUND);
        assertThat(requests).hasSize(1);
        assertThat(queue.tick()).isEqualTo(Step.WAIT);
        clock.advance(Duration.ofMillis(999));
        assertThat(queue.tick()).isEqualTo(Step.WAIT);
        assertThat(requests).hasSize(1);
        clock.advance(Duration.ofMillis(1));
        assertThat(queue.tick()).isIn(Step.NOT_FOUND, Step.FOUND);
        assertThat(requests).hasSize(2);

        // What is sent: the address text, the format, one result, the country. Nothing else.
        assertThat(requests).allSatisfy(r -> {
            assertThat(r.keySet()).containsExactly("q", "format", "limit", "countrycodes");
            assertThat(r).containsEntry("format", "jsonv2").containsEntry("limit", "1").containsEntry("countrycodes", "in");
        });
        assertThat(userAgents).containsOnly(USER_AGENT);
    }

    @Test
    void looksEachAddressUpOnceAndAgainOnlyWhenItChanges() throws Exception {
        String first = token();
        long id = vendor("१२ एमजी रोड, Café " + first, "APPROVED", false);
        String slug = jdbc.queryForObject("select slug from vendor_profiles where id = ?", String.class, id);
        assertThat(vendors.findStale(List.of(-1L), 1_000)).contains(id);
        answer = q -> q.contains(first)
                ? new Reply(200, "[{\"lat\":\"18.5246123\",\"lon\":\"73.8567\",\"display_name\":\"Pune\"}]")
                : new Reply(200, "[]");
        GeocodingQueue queue = queue(true);

        drain(queue);
        assertThat(asked(first)).isEqualTo(1);
        assertThat(requests.stream().filter(r -> r.get("q").contains(first)).findFirst().orElseThrow().get("q"))
                .as("address, city").isEqualTo("१२ एमजी रोड, Café " + first + ", Pune");
        Map<String, Object> found = row(id);
        assertThat((BigDecimal) found.get("latitude")).isEqualByComparingTo("18.524612");
        assertThat((BigDecimal) found.get("longitude")).isEqualByComparingTo("73.856700");
        assertThat(found.get("geocode_query_hash")).isEqualTo(LocationQuery.hash("१२ एमजी रोड, Café " + first, "Pune"));
        // SQL and Java agree on the fingerprint, also for text that is not ASCII: it is not stale any more.
        assertThat(vendors.findStale(List.of(-1L), 1_000)).doesNotContain(id);
        page(slug)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.location.latitude").value(18.52))
                .andExpect(jsonPath("$.data.location.longitude").value(73.86))
                .andExpect(jsonPath("$.data.location.precision").value("AREA"));

        // Later runs leave it alone.
        clock.advance(Duration.ofHours(3));
        drain(queue);
        drain(queue);
        assertThat(asked(first)).isEqualTo(1);

        // A new address: the old point is not shown, and the new address is looked up once.
        String second = token();
        jdbc.update("update vendor_profiles set address = ?, updated_at = now() where id = ?", "5 Lake Road " + second, id);
        page(slug).andExpect(jsonPath("$.data.location").doesNotExist());
        drain(queue);
        drain(queue);
        assertThat(asked(second)).isEqualTo(1);
        assertThat(asked(first)).isEqualTo(1);
        Map<String, Object> notFound = row(id);
        assertThat(notFound.get("latitude")).as("nothing found for the new address").isNull();
        assertThat(notFound.get("geocode_query_hash")).isEqualTo(LocationQuery.hash("5 Lake Road " + second, "Pune"));
        assertThat(notFound.get("geocoded_at")).isNotNull();

        // Nothing found is remembered too.
        clock.advance(Duration.ofDays(2));
        drain(queue);
        assertThat(asked(second)).isEqualTo(1);

        // The address taken away: the stored point is forgotten.
        jdbc.update("update vendor_profiles set latitude = 18.5, longitude = 73.8 where id = ?", id);
        jdbc.update("update vendor_profiles set address = null where id = ?", id);
        drain(queue);
        Map<String, Object> removed = row(id);
        assertThat(removed.get("latitude")).isNull();
        assertThat(removed.get("geocode_query_hash")).isNull();
        assertThat(removed.get("geocoded_at")).isNull();
    }

    @Test
    void aFailurePausesTheQueueAndTheAddressIsTriedLater() {
        String failing = token();
        long id = vendor("8 Station Road " + failing, "APPROVED", false);
        answer = q -> q.contains(failing) && asked(failing) == 1
                ? new Reply(503, "{\"error\":\"busy\"}")
                : new Reply(200, q.contains(failing) ? "[{\"lat\":\"18.5\",\"lon\":\"73.8\"}]" : "[]");
        GeocodingQueue queue = queue(true);

        Step step = Step.IDLE;
        for (int i = 0; i < 2_000 && asked(failing) == 0; i++) {
            clock.advance(Duration.ofSeconds(1));
            step = queue.tick();
        }
        assertThat(step).isEqualTo(Step.FAILED);
        int sent = requests.size();

        // Paused: no request at all for a minute.
        clock.advance(Duration.ofSeconds(30));
        assertThat(queue.tick()).isEqualTo(Step.WAIT);
        assertThat(requests).hasSize(sent);

        // Then the queue goes on, but this address waits ten minutes.
        clock.advance(Duration.ofSeconds(31));
        drain(queue);
        assertThat(asked(failing)).isEqualTo(1);
        assertThat(row(id).get("geocoded_at")).isNull();

        clock.advance(Duration.ofMinutes(10));
        drain(queue);
        assertThat(asked(failing)).isEqualTo(2);
        assertThat((BigDecimal) row(id).get("latitude")).isEqualByComparingTo("18.5");
    }

    @Test
    void oneVendorGetsAtMostFiveLookupsADayHoweverOftenItsAddressChanges() {
        int allowed = GeocodingQueue.LOOKUPS_PER_VENDOR;
        assertThat(allowed).isEqualTo(5);
        String[] tokens = new String[allowed + 1];
        String[] addresses = new String[allowed + 1];
        for (int i = 0; i < tokens.length; i++) {
            tokens[i] = token();
            addresses[i] = (i + 1) + " Budget Road " + tokens[i];
        }
        long id = vendor(addresses[0], "APPROVED", false);
        GeocodingQueue queue = queue(true);
        drain(queue);
        for (int i = 1; i < addresses.length; i++) {
            jdbc.update("update vendor_profiles set address = ?, updated_at = now() where id = ?", addresses[i], id);
            drain(queue);
        }

        // Five addresses looked up, once each; the sixth waits.
        for (int i = 0; i < allowed; i++) {
            assertThat(asked(tokens[i])).as("address %d", i + 1).isEqualTo(1);
        }
        String newest = tokens[allowed];
        assertThat(asked(newest)).isZero();
        assertThat(vendors.findStale(List.of(-1L), 1_000)).contains(id);

        // Other vendors are still looked up meanwhile.
        String other = token();
        vendor("7 Other Road " + other, "APPROVED", false);
        clock.advance(Duration.ofHours(12));
        drain(queue);
        assertThat(asked(other)).isEqualTo(1);
        assertThat(asked(newest)).isZero();

        // A day after the earlier lookups, the newest address is looked up, once.
        clock.advance(Duration.ofHours(12));
        drain(queue);
        drain(queue);
        assertThat(asked(newest)).isEqualTo(1);
        assertThat(row(id).get("geocode_query_hash")).isEqualTo(LocationQuery.hash(addresses[allowed], "Pune"));
    }

    @Test
    void onlyApprovedVendorsThatAreNotDemoAreLookedUp() {
        String pending = token();
        String demo = token();
        vendor("4 Pending Road " + pending, "PENDING", false);
        vendor("6 Demo Road " + demo, "APPROVED", true);
        long noAddress = vendor("   ", "APPROVED", false);
        GeocodingQueue queue = queue(true);

        drain(queue);
        assertThat(asked(pending)).isZero();
        assertThat(asked(demo)).isZero();
        assertThat(row(noAddress).get("geocoded_at")).isNull();
    }

    @Test
    void doesNothingWhenOff() {
        vendor("9 Quiet Road " + token(), "APPROVED", false);
        GeocodingQueue queue = queue(false);

        for (int i = 0; i < 5; i++) {
            clock.advance(Duration.ofSeconds(1));
            queue.run();
        }
        assertThat(requests).isEmpty();
    }

    /** A clock the test moves by hand. */
    static final class MovableClock extends Clock {

        private volatile Instant now;

        MovableClock(Instant start) {
            now = start;
        }

        void advance(Duration by) {
            now = now.plus(by);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }
}
