package com.eventora.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/**
 * The admin reports and the bookings and payments lists. Other tests add rows too, so the report
 * checks compare before and after, on a month far in the past that only this test writes to.
 */
class AdminReportIntegrationTest extends AdminTestSupport {

    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");

    /** The customer this test marks as demo data; other suites count the demo accounts. */
    private String demoCustomer;

    @AfterEach
    void unmarkTheDemoCustomer() {
        if (demoCustomer != null) {
            jdbcTemplate.update("UPDATE users SET is_demo = false WHERE email = ?", demoCustomer);
        }
    }

    @Test
    void reportsCountEachMonthAndCanLeaveOutDemoData() throws Exception {
        String admin = admin();
        YearMonth month = YearMonth.now(INDIA).minusMonths(20);
        OffsetDateTime at = month.atDay(15).atTime(12, 0).atZone(INDIA).toOffsetDateTime();
        String label = month.toString();

        Map<String, String> before = snapshot(admin);

        // Signups: two customers (one marked as demo data) and a vendor.
        String customerEmail = uniqueEmail("report");
        String customer = bearer(registerCustomer(customerEmail));
        demoCustomer = uniqueEmail("report");
        registerCustomer(demoCustomer);
        String vendorEmail = uniqueEmail("report");
        registerVendor(vendorEmail, "Report Lens Co");
        jdbcTemplate.update("UPDATE users SET created_at = ? WHERE email IN (?, ?, ?)", at, customerEmail, demoCustomer,
                vendorEmail);
        jdbcTemplate.update("UPDATE users SET is_demo = true WHERE email = ?", demoCustomer);

        // The vendor is approved, then gets two requests: one completed with payments, one cancelled (demo).
        long vendorId = unlistAfterTest(vendorProfileId(vendorEmail));
        String slug = JsonPath.read(postEmpty("/api/admin/vendors/" + vendorId + "/approve", admin)
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.data.slug");
        long completedEvent = createEvent(customer, nextDate(), 40);
        long cancelledEvent = createEvent(customer, nextDate(), 40);
        long completed = request(customer, completedEvent, slug, null, null, null);
        long cancelled = request(customer, cancelledEvent, slug, null, null, null);
        jdbcTemplate.update("UPDATE events SET created_at = ? WHERE id IN (?, ?)", at, completedEvent, cancelledEvent);
        jdbcTemplate.update("""
                UPDATE bookings SET created_at = ?, status = 'COMPLETED', agreed_amount = 50000, confirmed_at = ?,
                                    completed_at = ? WHERE id = ?""", at, at, at, completed);
        jdbcTemplate.update("""
                UPDATE bookings SET created_at = ?, status = 'CANCELLED', cancelled_at = ?, cancelled_by = 'CUSTOMER',
                                    is_demo = true WHERE id = ?""", at, at, cancelled);
        Long advance = jdbcTemplate.queryForObject("""
                INSERT INTO payments (booking_id, amount, kind, method, status, paid_at, confirmed_at)
                VALUES (?, 20000, 'ADVANCE', 'UPI', 'CONFIRMED', ?, ?) RETURNING id""", Long.class, completed, at, at);
        jdbcTemplate.update("""
                INSERT INTO payments (booking_id, amount, kind, method, status, paid_at, confirmed_at, refund_of_id)
                VALUES (?, 5000, 'REFUND', 'UPI', 'CONFIRMED', ?, ?, ?)""", completed, at, at, advance);
        // Recorded by the customer but not confirmed: not counted as paid.
        jdbcTemplate.update("""
                INSERT INTO payments (booking_id, amount, kind, method, status, paid_at)
                VALUES (?, 1000, 'FINAL', 'CASH', 'RECORDED', ?)""", completed, at);

        Map<String, String> after = snapshot(admin);

        assertThat(delta(before, after, "signups", label, "customers")).isEqualTo(2);
        assertThat(delta(before, after, "signups", label, "vendors")).isEqualTo(1);
        assertThat(delta(before, after, "signups-x", label, "customers")).isEqualTo(1);
        assertThat(delta(before, after, "signups-x", label, "vendors")).isEqualTo(1);
        assertThat(demoRows(after, "signups") - demoRows(before, "signups")).isEqualTo(1);
        assertThat(demoRows(after, "signups-x")).isZero();

        assertThat(delta(before, after, "bookings", label, "requested")).isEqualTo(2);
        assertThat(delta(before, after, "bookings", label, "confirmed")).isEqualTo(1);
        assertThat(delta(before, after, "bookings", label, "cancelled")).isEqualTo(1);
        assertThat(delta(before, after, "bookings-x", label, "requested")).isEqualTo(1);
        assertThat(delta(before, after, "bookings-x", label, "cancelled")).isZero();
        assertThat(demoRows(after, "bookings") - demoRows(before, "bookings")).isEqualTo(1);
        assertThat(demoRows(after, "bookings-x")).isZero();

        assertThat(money(after, "revenue", label, "agreed").subtract(money(before, "revenue", label, "agreed")))
                .isEqualByComparingTo("50000");
        assertThat(money(after, "revenue", label, "paid").subtract(money(before, "revenue", label, "paid")))
                .isEqualByComparingTo("15000");

        assertThat(row(after, "categories", "code", "photographers", "vendors")
                - row(before, "categories", "code", "photographers", "vendors")).isEqualTo(1);
        assertThat(row(after, "categories", "code", "photographers", "bookings")
                - row(before, "categories", "code", "photographers", "bookings")).isEqualTo(2);
        assertThat(row(after, "categories-x", "code", "photographers", "bookings")
                - row(before, "categories-x", "code", "photographers", "bookings")).isEqualTo(1);
        assertThat(row(after, "cities", "city", "Pune", "vendors") - row(before, "cities", "city", "Pune", "vendors"))
                .isEqualTo(1);
        assertThat(row(after, "cities", "city", "Pune", "events") - row(before, "cities", "city", "Pune", "events"))
                .isEqualTo(2);
        assertThat(row(after, "cities", "city", "Pune", "bookings")
                - row(before, "cities", "city", "Pune", "bookings")).isEqualTo(2);
        assertThat(row(after, "cities-x", "city", "Pune", "bookings")
                - row(before, "cities-x", "city", "Pune", "bookings")).isEqualTo(1);

        // The bookings list finds the booking by its reference; the payments list adds up what it matches.
        String ref = jdbcTemplate.queryForObject("SELECT booking_ref FROM bookings WHERE id = ?", String.class, completed);
        getAs("/api/admin/bookings?q=" + ref.toLowerCase(), admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(1))
                .andExpect(jsonPath("$.data.items[0].status").value("COMPLETED"))
                .andExpect(jsonPath("$.data.items[0].customerEmail").value(customerEmail))
                .andExpect(jsonPath("$.data.items[0].vendorName").value("Report Lens Co"))
                .andExpect(jsonPath("$.data.items[0].agreedAmount").value(50000.0));
        mvc.perform(get("/api/admin/bookings").header(HttpHeaders.AUTHORIZATION, admin)
                        .param("status", "CANCELLED").param("q", "report lens"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(1))
                .andExpect(jsonPath("$.data.items[0].demo").value(true));
        for (String filter : List.of("", "?status=CONFIRMED", "?method=UPI", "?status=RECORDED&method=CASH")) {
            String where = switch (filter) {
                case "?status=CONFIRMED" -> " WHERE status = 'CONFIRMED'";
                case "?method=UPI" -> " WHERE method = 'UPI'";
                case "?status=RECORDED&method=CASH" -> " WHERE status = 'RECORDED' AND method = 'CASH'";
                default -> "";
            };
            Map<String, Object> expected = jdbcTemplate.queryForMap("""
                    SELECT count(*) AS n,
                           COALESCE(sum(amount) FILTER (WHERE status = 'CONFIRMED' AND kind <> 'REFUND'), 0) AS confirmed,
                           COALESCE(sum(amount) FILTER (WHERE status = 'CONFIRMED' AND kind = 'REFUND'), 0) AS refunded,
                           COALESCE(sum(amount) FILTER (WHERE status = 'RECORDED' AND kind <> 'REFUND'), 0) AS awaiting
                    FROM payments""" + where);
            String body = getAs("/api/admin/payments" + filter, admin).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            assertThat(((Number) JsonPath.read(body, "$.data.totalItems")).longValue()).isEqualTo(expected.get("n"));
            assertThat(new BigDecimal(JsonPath.read(body, "$.data.totals.confirmed").toString()))
                    .isEqualByComparingTo((BigDecimal) expected.get("confirmed"));
            assertThat(new BigDecimal(JsonPath.read(body, "$.data.totals.refunded").toString()))
                    .isEqualByComparingTo((BigDecimal) expected.get("refunded"));
            assertThat(new BigDecimal(JsonPath.read(body, "$.data.totals.awaitingConfirmation").toString()))
                    .isEqualByComparingTo((BigDecimal) expected.get("awaiting"));
        }
    }

    @Test
    void aReportCoversTheChosenMonthsUpToThisOne() throws Exception {
        String admin = admin();
        YearMonth now = YearMonth.now(INDIA);
        getAs("/api/admin/reports/signups?months=3", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.months", hasSize(3)))
                .andExpect(jsonPath("$.data.months[0].month").value(now.minusMonths(2).toString()))
                .andExpect(jsonPath("$.data.months[2].month").value(now.toString()));
        getAs("/api/admin/reports/revenue", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.months", hasSize(6)));
        for (String months : List.of("0", "25")) {
            getAs("/api/admin/reports/bookings?months=" + months, admin)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.fields.months").exists());
        }
    }

    /** Every report over 24 months, with demo data (key) and without (key-x). */
    private Map<String, String> snapshot(String admin) throws Exception {
        Map<String, String> bodies = new java.util.HashMap<>();
        for (String type : List.of("signups", "bookings", "revenue", "categories", "cities")) {
            bodies.put(type, report(admin, type, false));
            bodies.put(type + "-x", report(admin, type, true));
        }
        return bodies;
    }

    private String report(String admin, String type, boolean excludeDemo) throws Exception {
        return getAs("/api/admin/reports/" + type + "?months=24&excludeDemo=" + excludeDemo, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.demoRows").exists())
                .andReturn().getResponse().getContentAsString();
    }

    private static long delta(Map<String, String> before, Map<String, String> after, String key, String month,
                              String field) {
        return monthValue(after.get(key), month, field) - monthValue(before.get(key), month, field);
    }

    private static long monthValue(String body, String month, String field) {
        List<Number> values = JsonPath.read(body, "$.data.months[?(@.month == '" + month + "')]." + field);
        assertThat(values).hasSize(1);
        return values.getFirst().longValue();
    }

    private static BigDecimal money(Map<String, String> bodies, String key, String month, String field) {
        List<Object> values = JsonPath.read(bodies.get(key), "$.data.months[?(@.month == '" + month + "')]." + field);
        return new BigDecimal(values.getFirst().toString());
    }

    private static long demoRows(Map<String, String> bodies, String key) {
        return ((Number) JsonPath.read(bodies.get(key), "$.data.demoRows")).longValue();
    }

    /** A count from a categories or cities row; 0 when the row isn't listed (nothing to count). */
    private static long row(Map<String, String> bodies, String key, String by, String value, String field) {
        List<Number> values = JsonPath.read(bodies.get(key), "$.data.rows[?(@." + by + " == '" + value + "')]." + field);
        return values.isEmpty() ? 0 : values.getFirst().longValue();
    }
}
