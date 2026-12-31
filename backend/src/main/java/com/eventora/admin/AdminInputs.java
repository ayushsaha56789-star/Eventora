package com.eventora.admin;

import com.eventora.common.exception.ApiException;
import com.eventora.common.validation.PlainText;
import java.util.Locale;
import java.util.Map;

/** Checks shared by the admin tools: reasons and notes, and list searches. */
public final class AdminInputs {

    public static final int NOTE_MIN = 3;
    public static final int NOTE_MAX = 500;
    public static final int SEARCH_MAX = 100;

    private AdminInputs() {
    }

    /**
     * A reason or note, trimmed: 3–500 characters of {@link PlainText} (line breaks allowed), or null
     * when it is optional and left empty.
     * Refused as a field error on {@code field} otherwise.
     */
    public static String note(String field, String raw, boolean required) {
        String value = raw == null ? null : raw.strip();
        if (value == null || value.isEmpty()) {
            if (required) {
                throw ApiException.invalidFields(Map.of(field, "Write a short reason (3 to 500 characters)."));
            }
            return null;
        }
        if (value.length() < NOTE_MIN || value.length() > NOTE_MAX) {
            throw ApiException.invalidFields(Map.of(field, "Use 3 to 500 characters."));
        }
        if (!PlainText.Validator.isPlain(value, true)) {
            throw ApiException.invalidFields(Map.of(field, PlainText.MESSAGE));
        }
        return value;
    }

    /** A LIKE pattern for a search, lower case with %, _ and \ escaped; null for an empty search. */
    public static String likePattern(String q) {
        if (q == null || q.isBlank()) {
            return null;
        }
        String value = q.strip().toLowerCase(Locale.ROOT);
        if (value.length() > SEARCH_MAX) {
            throw ApiException.invalidFields(Map.of("q", "Search with at most 100 characters."));
        }
        return "%" + value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    }
}
