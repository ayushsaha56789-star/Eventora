package com.eventora.common.web;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;

/** Builds URL-safe slugs such as {@code saffron-table-catering-mumbai}. */
public final class Slugs {

    /** Path segments under /api/vendors that a vendor slug must never take. */
    public static final Set<String> RESERVED = Set.of("me", "map", "compare", "search", "new", "admin");

    private static final int MAX_LENGTH = 120;

    private Slugs() {}

    public static String slugify(String input) {
        if (input == null) {
            return "";
        }
        String ascii = Normalizer.normalize(input, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        String slug = ascii.toLowerCase(Locale.ROOT)
                .replace("&", " and ")
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("(^-+|-+$)", "");
        if (slug.length() > MAX_LENGTH) {
            slug = slug.substring(0, MAX_LENGTH).replaceAll("-+$", "");
        }
        return slug;
    }
}
