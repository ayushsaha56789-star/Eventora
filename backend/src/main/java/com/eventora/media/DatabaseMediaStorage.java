package com.eventora.media;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Photo bytes in the {@code media_blobs} table. JDBC joins the surrounding JPA transaction (same
 * data source), so a photo row and its bytes are saved or rolled back together.
 */
@Component
class DatabaseMediaStorage implements MediaStorage {

    private final JdbcTemplate jdbc;

    DatabaseMediaStorage(DataSource dataSource) {
        this.jdbc = new JdbcTemplate(dataSource);
    }

    @Override
    public String store(byte[] content) {
        String key = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO media_blobs (storage_key, content) VALUES (?, ?)", key, content);
        return key;
    }

    @Override
    public Optional<byte[]> read(String key) {
        List<byte[]> rows = jdbc.query("SELECT content FROM media_blobs WHERE storage_key = ?",
                (rs, n) -> rs.getBytes(1), key);
        return rows.stream().findFirst();
    }

    @Override
    public void delete(String key) {
        jdbc.update("DELETE FROM media_blobs WHERE storage_key = ?", key);
    }
}
