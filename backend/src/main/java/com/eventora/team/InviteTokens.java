package com.eventora.team;

import com.eventora.guest.RsvpTokens;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Codes for the private invitation links: 32 random bytes, URL-safe Base64 without padding (43
 * characters), the same shape as RSVP links. Only {@link #hash} of a code is stored.
 */
public final class InviteTokens {

    private InviteTokens() {
    }

    public static String next() {
        return RsvpTokens.next();
    }

    /** False for anything that cannot be a code, so it is refused without a database lookup. */
    public static boolean wellFormed(String token) {
        return RsvpTokens.wellFormed(token);
    }

    /** SHA-256 of the code, as 64 lowercase hex characters. */
    public static String hash(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
