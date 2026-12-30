package com.eventora.admin;

import com.eventora.common.exception.ApiException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Report data for the admin charts. A period is the current month and the months before it, in
 * India time. Rows from the demo data can be left out; {@code demoRows} says how many were counted.
 * Amounts are what was recorded in Eventora; no money moves through the app.
 */
@Service
public class AdminReportService {

    public static final int MONTHS_MIN = 1;
    public static final int MONTHS_MAX = 24;
    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("yyyy-MM");
    /** The month of a timestamp column in India time, as YYYY-MM. */
    private static final String MONTH_OF = "to_char(%s AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')";

    private final JdbcClient jdbc;
    private final Clock clock;

    public AdminReportService(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public record SignupsMonth(String month, long customers, long vendors) {}

    public record SignupsReport(List<SignupsMonth> months, long demoRows) {}

    public record BookingsMonth(String month, long requested, long confirmed, long cancelled) {}

    public record BookingsReport(List<BookingsMonth> months, long demoRows) {}

    public record RevenueMonth(String month, BigDecimal agreed, BigDecimal paid) {}

    public record RevenueReport(List<RevenueMonth> months, long demoRows) {}

    public record CategoryRow(String code, String name, String icon, long vendors, long bookings) {}

    public record CategoriesReport(List<CategoryRow> rows, long demoRows) {}

    public record CityRow(String city, long vendors, long events, long bookings) {}

    public record CitiesReport(List<CityRow> rows, long demoRows) {}

    /** The months of a report, oldest first, and the instants they span. */
    record Period(List<String> months, OffsetDateTime from, OffsetDateTime to) {}

    Period period(int months) {
        if (months < MONTHS_MIN || months > MONTHS_MAX) {
            throw ApiException.invalidFields(Map.of("months", "Choose 1 to 24 months."));
        }
        YearMonth current = YearMonth.now(clock.withZone(INDIA));
        YearMonth first = current.minusMonths(months - 1L);
        List<String> labels = new ArrayList<>();
        for (YearMonth m = first; !m.isAfter(current); m = m.plusMonths(1)) {
            labels.add(m.format(MONTH));
        }
        return new Period(labels, utc(first), utc(current.plusMonths(1)));
    }

    /** New customer and vendor accounts per month. */
    @Transactional(readOnly = true)
    public SignupsReport signups(int months, boolean excludeDemo) {
        Period period = period(months);
        String sql = "SELECT " + MONTH_OF.formatted("created_at") + """
                 AS month,
                       count(*) FILTER (WHERE role = 'CUSTOMER') AS customers,
                       count(*) FILTER (WHERE role = 'VENDOR') AS vendors,
                       count(*) FILTER (WHERE is_demo) AS demo
                FROM users
                WHERE role IN ('CUSTOMER', 'VENDOR') AND created_at >= :from AND created_at < :to
                """ + demo(excludeDemo, "is_demo") + " GROUP BY 1";
        Map<String, SignupsMonth> byMonth = new HashMap<>();
        long[] demoRows = {0};
        jdbc.sql(sql).param("from", period.from()).param("to", period.to()).query((rs, n) -> {
            byMonth.put(rs.getString("month"), new SignupsMonth(rs.getString("month"), rs.getLong("customers"),
                    rs.getLong("vendors")));
            demoRows[0] += rs.getLong("demo");
            return null;
        }).list();
        return new SignupsReport(period.months().stream()
                .map(m -> byMonth.getOrDefault(m, new SignupsMonth(m, 0, 0))).toList(), demoRows[0]);
    }

    /** Bookings requested (by request date), confirmed (by confirmation date) and cancelled, per month. */
    @Transactional(readOnly = true)
    public BookingsReport bookings(int months, boolean excludeDemo) {
        Period period = period(months);
        String counted = "WITH counted AS ("
                + event("created_at", 1, 0, 0) + " UNION ALL "
                + event("confirmed_at", 0, 1, 0) + " UNION ALL "
                + event("cancelled_at", 0, 0, 1) + ") ";
        String where = excludeDemo ? " WHERE NOT is_demo" : "";
        Map<String, BookingsMonth> byMonth = new HashMap<>();
        jdbc.sql(counted + "SELECT month, sum(requested) AS requested, sum(confirmed) AS confirmed, "
                        + "sum(cancelled) AS cancelled FROM counted" + where + " GROUP BY month")
                .param("from", period.from()).param("to", period.to())
                .query((rs, n) -> byMonth.put(rs.getString("month"), new BookingsMonth(rs.getString("month"),
                        rs.getLong("requested"), rs.getLong("confirmed"), rs.getLong("cancelled"))))
                .list();
        long demoRows = excludeDemo ? 0 : jdbc.sql(counted + "SELECT count(DISTINCT id) FROM counted WHERE is_demo")
                .param("from", period.from()).param("to", period.to()).query(Long.class).single();
        return new BookingsReport(period.months().stream()
                .map(m -> byMonth.getOrDefault(m, new BookingsMonth(m, 0, 0, 0))).toList(), demoRows);
    }

    /** One row per booking whose {@code column} falls in the period, counted in one of the three columns. */
    private static String event(String column, int requested, int confirmed, int cancelled) {
        return "SELECT id, is_demo, " + MONTH_OF.formatted(column) + " AS month, " + requested + " AS requested, "
                + confirmed + " AS confirmed, " + cancelled + " AS cancelled FROM bookings WHERE " + column
                + " >= :from AND " + column + " < :to";
    }

    /**
     * Agreed value of bookings confirmed in the month that are still confirmed or completed, and
     * payments confirmed in the month less refunds confirmed in it (by {@code confirmed_at}, as the
     * vendor's earnings count them).
     */
    @Transactional(readOnly = true)
    public RevenueReport revenue(int months, boolean excludeDemo) {
        Period period = period(months);
        Map<String, BigDecimal> agreed = new HashMap<>();
        Map<String, BigDecimal> paid = new HashMap<>();
        long[] demoRows = {0};
        jdbc.sql("SELECT " + MONTH_OF.formatted("confirmed_at") + """
                         AS month, COALESCE(sum(agreed_amount), 0) AS amount, count(*) FILTER (WHERE is_demo) AS demo
                        FROM bookings
                        WHERE status IN ('CONFIRMED', 'COMPLETED') AND agreed_amount IS NOT NULL
                          AND confirmed_at >= :from AND confirmed_at < :to
                        """ + demo(excludeDemo, "is_demo") + " GROUP BY 1")
                .param("from", period.from()).param("to", period.to())
                .query((rs, n) -> {
                    agreed.put(rs.getString("month"), rs.getBigDecimal("amount"));
                    demoRows[0] += rs.getLong("demo");
                    return null;
                }).list();
        jdbc.sql("SELECT " + MONTH_OF.formatted("confirmed_at") + """
                         AS month,
                               COALESCE(sum(CASE WHEN kind = 'REFUND' THEN -amount ELSE amount END), 0) AS amount,
                               count(*) FILTER (WHERE is_demo) AS demo
                        FROM payments
                        WHERE status = 'CONFIRMED' AND confirmed_at >= :from AND confirmed_at < :to
                        """ + demo(excludeDemo, "is_demo") + " GROUP BY 1")
                .param("from", period.from()).param("to", period.to())
                .query((rs, n) -> {
                    paid.put(rs.getString("month"), rs.getBigDecimal("amount"));
                    demoRows[0] += rs.getLong("demo");
                    return null;
                }).list();
        return new RevenueReport(period.months().stream()
                .map(m -> new RevenueMonth(m, agreed.getOrDefault(m, BigDecimal.ZERO).setScale(2),
                        paid.getOrDefault(m, BigDecimal.ZERO).setScale(2)))
                .toList(), demoRows[0]);
    }

    /**
     * Per service category: approved vendors offering it (as their primary category or one they
     * list) and bookings in the period with vendors whose primary category it is. Most bookings first.
     */
    @Transactional(readOnly = true)
    public CategoriesReport categories(int months, boolean excludeDemo) {
        Period period = period(months);
        String vendorDemo = excludeDemo ? " AND NOT vp.is_demo" : "";
        String bookingDemo = excludeDemo ? " AND NOT b.is_demo" : "";
        String sql = """
                WITH offered AS (
                    SELECT DISTINCT links.category_id, vp.id AS vendor_id, vp.is_demo
                    FROM (SELECT primary_category_id AS category_id, id AS vendor_id FROM vendor_profiles
                          UNION SELECT vendor_category_id, vendor_profile_id FROM vendor_profile_categories) links
                    JOIN vendor_profiles vp ON vp.id = links.vendor_id
                    WHERE vp.verification_status = 'APPROVED'""" + vendorDemo + """
                ),
                booked AS (
                    SELECT vp.primary_category_id AS category_id, b.id AS booking_id, b.is_demo
                    FROM bookings b JOIN vendor_profiles vp ON vp.id = b.vendor_profile_id
                    WHERE b.created_at >= :from AND b.created_at < :to""" + bookingDemo + """
                )
                SELECT vc.code, vc.name, vc.icon,
                       (SELECT count(*) FROM offered o WHERE o.category_id = vc.id) AS vendors,
                       (SELECT count(*) FROM booked k WHERE k.category_id = vc.id) AS bookings,
                       (SELECT count(*) FROM offered o WHERE o.category_id = vc.id AND o.is_demo)
                     + (SELECT count(*) FROM booked k WHERE k.category_id = vc.id AND k.is_demo) AS demo
                FROM vendor_categories vc
                ORDER BY bookings DESC, vendors DESC, vc.sort_order, vc.name
                """;
        List<CategoryRow> rows = new ArrayList<>();
        long[] demoRows = {0};
        jdbc.sql(sql).param("from", period.from()).param("to", period.to()).query((rs, n) -> {
            long vendors = rs.getLong("vendors");
            long bookings = rs.getLong("bookings");
            if (vendors > 0 || bookings > 0) {
                rows.add(new CategoryRow(rs.getString("code"), rs.getString("name"), rs.getString("icon"), vendors,
                        bookings));
                demoRows[0] += rs.getLong("demo");
            }
            return null;
        }).list();
        return new CategoriesReport(rows, demoRows[0]);
    }

    /**
     * Per city (spelling and case ignored): approved vendors based there, events created in the
     * period and bookings made in it for events there. Most bookings first.
     */
    @Transactional(readOnly = true)
    public CitiesReport cities(int months, boolean excludeDemo) {
        Period period = period(months);
        String vendorDemo = excludeDemo ? " AND NOT is_demo" : "";
        String eventDemo = excludeDemo ? " AND NOT is_demo" : "";
        String bookingDemo = excludeDemo ? " AND NOT b.is_demo" : "";
        String sql = """
                WITH rows AS (
                    SELECT lower(btrim(city)) AS city_key, 1 AS vendors, 0 AS events, 0 AS bookings, is_demo
                    FROM vendor_profiles WHERE verification_status = 'APPROVED'""" + vendorDemo + """

                    UNION ALL
                    SELECT lower(btrim(city)), 0, 1, 0, is_demo
                    FROM events WHERE created_at >= :from AND created_at < :to""" + eventDemo + """

                    UNION ALL
                    SELECT lower(btrim(e.city)), 0, 0, 1, b.is_demo
                    FROM bookings b JOIN events e ON e.id = b.event_id
                    WHERE b.created_at >= :from AND b.created_at < :to""" + bookingDemo + """

                )
                SELECT initcap(city_key) AS city, sum(vendors) AS vendors, sum(events) AS events,
                       sum(bookings) AS bookings, count(*) FILTER (WHERE is_demo) AS demo
                FROM rows
                WHERE city_key <> ''
                GROUP BY city_key
                ORDER BY bookings DESC, events DESC, vendors DESC, city_key
                """;
        List<CityRow> rows = new ArrayList<>();
        long[] demoRows = {0};
        jdbc.sql(sql).param("from", period.from()).param("to", period.to()).query((rs, n) -> {
            rows.add(new CityRow(rs.getString("city"), rs.getLong("vendors"), rs.getLong("events"),
                    rs.getLong("bookings")));
            demoRows[0] += rs.getLong("demo");
            return null;
        }).list();
        return new CitiesReport(rows, demoRows[0]);
    }

    private static String demo(boolean excludeDemo, String column) {
        return excludeDemo ? " AND NOT " + column : "";
    }

    private static OffsetDateTime utc(YearMonth month) {
        return month.atDay(1).atStartOfDay(INDIA).toInstant().atOffset(ZoneOffset.UTC);
    }
}
