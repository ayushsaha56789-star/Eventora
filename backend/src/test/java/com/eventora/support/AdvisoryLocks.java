package com.eventora.support;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * For tests of the per-account advisory locks: the test holds the lock on its own connection, then
 * checks that a request waits for it. Keys are computed the way the repositories compute them.
 */
public final class AdvisoryLocks {

    private AdvisoryLocks() {}

    /** The second key for an account id. */
    public static int key(long id) {
        return (int) (id % 2147483647L);
    }

    /** Takes the two-key transaction lock on a connection of its own. Closing ends that transaction. */
    public static Held hold(DataSource dataSource, int space, long id) throws SQLException {
        Connection connection = dataSource.getConnection();
        try {
            connection.setAutoCommit(false);
            try (PreparedStatement lock = connection.prepareStatement("SELECT pg_advisory_xact_lock(?, ?)")) {
                lock.setInt(1, space);
                lock.setInt(2, key(id));
                lock.execute();
            }
            return new Held(connection);
        } catch (SQLException | RuntimeException e) {
            connection.close();
            throw e;
        }
    }

    /** True once another session waits for this lock; false if none does within ten seconds. */
    public static boolean awaitWaiter(JdbcTemplate jdbc, int space, long id) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Long waiting = jdbc.queryForObject("""
                    SELECT count(*) FROM pg_locks
                    WHERE locktype = 'advisory' AND NOT granted AND objsubid = 2
                      AND classid::bigint = ? AND objid::bigint = ?
                    """, Long.class, space, key(id));
            if (waiting != null && waiting > 0) {
                return true;
            }
            Thread.sleep(25);
        }
        return false;
    }

    /** A lock the test holds. */
    public static final class Held implements AutoCloseable {

        private final Connection connection;
        private boolean open = true;

        private Held(Connection connection) {
            this.connection = connection;
        }

        /** Ends the transaction, which releases the lock and lets a waiting request go on. */
        public void release() throws SQLException {
            if (open) {
                open = false;
                try {
                    connection.rollback();
                } finally {
                    connection.close();
                }
            }
        }

        @Override
        public void close() throws SQLException {
            release();
        }
    }
}
