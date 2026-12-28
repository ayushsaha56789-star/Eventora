package com.eventora.guest;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Pattern;

/** RSVP links: 32 random bytes, URL-safe Base64 without padding (43 characters). */
public final class RsvpTokens {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern SHAPE = Pattern.compile("[A-Za-z0-9_-]{43}");

    private RsvpTokens() {
    }

    public static String next() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** False for anything that cannot be a token, so it is refused without a database lookup. */
    public static boolean wellFormed(String token) {
        return token != null && SHAPE.matcher(token).matches();
    }
}
