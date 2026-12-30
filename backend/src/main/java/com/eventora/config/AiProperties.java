package com.eventora.config;

import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.ai.*}: the AI assistant (see ai/AiService). Optional and free: without a Gemini
 * key, the assistant's quick tools answer from Eventora's own data and free chat is off.
 *
 * @param geminiKey   the Google Gemini API key ({@code GEMINI_API_KEY}); blank turns the model off.
 *                    It stays on the server and is sent to Google in a header, never in a URL or a log
 * @param model       the Gemini model ({@code GEMINI_MODEL}); the default alias follows Google's
 *                    current Flash model, which the free tier includes
 * @param baseUrl     the Gemini API address
 * @param timeout     how long one model answer may take
 * @param dailyLimit  model answers per customer per day (India time), 0 to 200; 0 turns the model off
 * @param maxRequests chat messages and quick tools per customer in each {@code window}, with or
 *                    without the model
 * @param window      see {@code maxRequests}
 * @param coolDown    how long the model is left alone after it could not be reached, or after
 *                    Google's own limit was reached and Google gave no time to wait
 */
@ConfigurationProperties("eventora.ai")
public record AiProperties(String geminiKey, String model, URI baseUrl, Duration timeout, Integer dailyLimit,
                           Integer maxRequests, Duration window, Duration coolDown) {

    public static final String DEFAULT_MODEL = "gemini-flash-latest";
    public static final URI GEMINI = URI.create("https://generativelanguage.googleapis.com");
    public static final int DEFAULT_DAILY_LIMIT = 20;
    public static final int MAX_DAILY_LIMIT = 200;

    public AiProperties {
        geminiKey = geminiKey == null ? "" : geminiKey.strip();
        model = model == null || model.isBlank() ? DEFAULT_MODEL : model.strip();
        if (!model.matches("[A-Za-z0-9._-]{1,80}")) {
            throw new IllegalArgumentException("eventora.ai.model must be a Gemini model name, such as " + DEFAULT_MODEL + ".");
        }
        baseUrl = baseUrl == null ? GEMINI : baseUrl;
        if (!"https".equals(baseUrl.getScheme()) && !"http".equals(baseUrl.getScheme())) {
            throw new IllegalArgumentException("eventora.ai.base-url must be an http or https address.");
        }
        timeout = positive(timeout, Duration.ofSeconds(30));
        dailyLimit = dailyLimit == null ? DEFAULT_DAILY_LIMIT : dailyLimit;
        if (dailyLimit < 0 || dailyLimit > MAX_DAILY_LIMIT) {
            throw new IllegalArgumentException("eventora.ai.daily-limit must be from 0 to " + MAX_DAILY_LIMIT + ".");
        }
        maxRequests = maxRequests == null || maxRequests <= 0 ? 60 : maxRequests;
        window = positive(window, Duration.ofMinutes(10));
        coolDown = positive(coolDown, Duration.ofSeconds(60));
    }

    /** True when a key is set. */
    public boolean configured() {
        return !geminiKey.isEmpty();
    }

    /** Never prints the key. */
    @Override
    public String toString() {
        return "AiProperties[geminiKey=" + (configured() ? "(set)" : "(none)") + ", model=" + model + ", baseUrl="
                + baseUrl + ", timeout=" + timeout + ", dailyLimit=" + dailyLimit + ", maxRequests=" + maxRequests
                + ", window=" + window + ", coolDown=" + coolDown + "]";
    }

    private static Duration positive(Duration value, Duration fallback) {
        return value == null || value.isNegative() || value.isZero() ? fallback : value;
    }
}
