package com.eventora.auth;

import com.eventora.common.exception.ApiException;
import com.eventora.config.RefreshProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Refresh tokens, which keep a user signed in while the access token stays short (15 minutes).
 * <ul>
 *   <li>A token is 32 random bytes. The browser keeps it in an HttpOnly cookie; the database keeps
 *       only its SHA-256 hash.</li>
 *   <li>Each token works once. Using it replaces it with a new one in the same family (one family
 *       per sign-in), and the expiry starts again: a sign-in lasts while the app keeps being used.</li>
 *   <li>A replaced token used again means someone else has a copy. The whole family is revoked, so
 *       that sign-in ends for both. Within {@code reuse-grace} of the replacement it is taken to be
 *       two tabs refreshing at the same moment instead, and the second also gets a new token.</li>
 * </ul>
 */
@Service
public class RefreshTokenService {

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);
    private static final int TOKEN_BYTES = 32;
    /** 32 bytes in unpadded base64url. Anything else is not one of ours and is not looked up. */
    private static final Pattern TOKEN_SHAPE = Pattern.compile("^[A-Za-z0-9_-]{43}$");

    private final RefreshTokenRepository tokens;
    private final RefreshProperties properties;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public RefreshTokenService(RefreshTokenRepository tokens, RefreshProperties properties, Clock clock) {
        this.tokens = tokens;
        this.properties = properties;
        this.clock = clock;
    }

    /** A new token for the browser. {@code value} goes into the cookie and nowhere else. */
    public record Issued(String value, Instant expiresAt, boolean remember) {}

    /** Starts the token family of a new sign-in. */
    @Transactional
    public Issued start(Long userId, boolean remember) {
        return issue(userId, UUID.randomUUID(), remember, clock.instant());
    }

    /**
     * Finds the presented token and locks it until the transaction ends. Throws 401
     * {@code SESSION_ENDED} when it is missing, unknown, expired or revoked, and also when it was
     * replaced longer ago than {@code reuse-grace}: that family is then revoked.
     */
    @Transactional(propagation = Propagation.MANDATORY, noRollbackFor = ApiException.class)
    RefreshToken claim(String presented) {
        String hash = hashOf(presented);
        RefreshToken token = hash == null ? null : tokens.findByHashForUpdate(hash).orElse(null);
        Instant now = clock.instant();
        if (token == null || token.getRevokedAt() != null || !token.getExpiresAt().isAfter(now)) {
            throw sessionEnded();
        }
        if (token.getReplacedAt() != null && token.getReplacedAt().plus(properties.reuseGrace()).isBefore(now)) {
            tokens.revokeFamily(token.getFamilyId(), now);
            log.warn("A replaced sign-in token was used again; ended that sign-in of user {}", token.getUserId());
            throw sessionEnded();
        }
        return token;
    }

    /** Replaces a claimed token with the next one of its family. */
    @Transactional(propagation = Propagation.MANDATORY)
    Issued replace(RefreshToken current) {
        Instant now = clock.instant();
        if (current.getReplacedAt() == null) {
            current.setReplacedAt(now);
        }
        return issue(current.getUserId(), current.getFamilyId(), current.isRemember(), now);
    }

    /** Ends the sign-in a claimed token belongs to. */
    @Transactional(propagation = Propagation.MANDATORY)
    void endFamily(RefreshToken token) {
        tokens.revokeFamily(token.getFamilyId(), clock.instant());
    }

    /** Signing out: ends the sign-in the token belongs to. Unknown or missing tokens are ignored. */
    @Transactional
    public void revoke(String presented) {
        String hash = hashOf(presented);
        if (hash != null) {
            tokens.findByHashForUpdate(hash).ifPresent(token -> tokens.revokeFamily(token.getFamilyId(), clock.instant()));
        }
    }

    /** Ends every sign-in of a user, on every device. */
    @Transactional
    public void revokeAll(Long userId) {
        tokens.revokeAllOfUser(userId, clock.instant());
    }

    /** Expired tokens can never be used again; deleting them keeps the table small. */
    @Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT1H")
    @Transactional
    public void deleteExpired() {
        int deleted = tokens.deleteExpiredBefore(clock.instant());
        if (deleted > 0) {
            log.debug("Deleted {} expired sign-in tokens", deleted);
        }
    }

    static ApiException sessionEnded() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "SESSION_ENDED", "Your session has ended. Please sign in again.");
    }

    private Issued issue(Long userId, UUID family, boolean remember, Instant now) {
        byte[] bytes = new byte[TOKEN_BYTES];
        random.nextBytes(bytes);
        String value = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = now.plus(remember ? properties.rememberFor() : properties.sessionFor());
        tokens.save(new RefreshToken(userId, sha256(value), family, remember, now, expiresAt));
        return new Issued(value, expiresAt, remember);
    }

    private static String hashOf(String presented) {
        return presented != null && TOKEN_SHAPE.matcher(presented).matches() ? sha256(presented) : null;
    }

    private static String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
