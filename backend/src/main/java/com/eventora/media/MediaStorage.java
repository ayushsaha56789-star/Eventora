package com.eventora.media;

import java.util.Optional;

/**
 * Where photo bytes live. The only implementation keeps them in PostgreSQL
 * ({@link DatabaseMediaStorage}), so the app needs no paid storage service. A file store could
 * implement this later without touching the rest of the code.
 */
public interface MediaStorage {

    /** Saves the bytes in the current transaction and returns a new key for them. */
    String store(byte[] content);

    Optional<byte[]> read(String key);

    void delete(String key);
}
