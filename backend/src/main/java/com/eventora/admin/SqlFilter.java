package com.eventora.admin;

import com.eventora.common.api.PageResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The WHERE clause of an admin list, built from the filters that were given. Clauses are fixed
 * SQL written in this package; only values go in as parameters.
 */
final class SqlFilter {

    private final List<String> clauses = new ArrayList<>();
    private final Map<String, Object> params = new LinkedHashMap<>();

    /** Adds the clause when {@code value} isn't null. Enums are sent by name. */
    SqlFilter when(Object value, String clause, String param) {
        if (value != null) {
            clauses.add(clause);
            params.put(param, value instanceof Enum<?> e ? e.name() : value);
        }
        return this;
    }

    SqlFilter always(String clause) {
        clauses.add(clause);
        return this;
    }

    String where() {
        return clauses.isEmpty() ? "" : " WHERE " + String.join(" AND ", clauses);
    }

    Map<String, Object> params() {
        return params;
    }

    /**
     * One page of rows: {@code select} is the SELECT … FROM … JOIN part, {@code orderBy} the ORDER BY
     * columns. The total is counted over the same FROM and WHERE.
     */
    <T> PageResponse<T> page(JdbcClient jdbc, String select, String from, String orderBy, int page, int size,
                             RowMapper<T> mapper) {
        long total = jdbc.sql("SELECT count(*) " + from + where()).params(params).query(Long.class).single();
        List<T> items = jdbc.sql(select + " " + from + where() + " ORDER BY " + orderBy + " LIMIT :limit OFFSET :offset")
                .params(params)
                .param("limit", size)
                .param("offset", (long) page * size)
                .query(mapper).list();
        int totalPages = (int) ((total + size - 1) / size);
        return new PageResponse<>(items, page, size, total, totalPages);
    }

    static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    static Long longOrNull(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : value;
    }
}
