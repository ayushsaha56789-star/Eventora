package com.eventora.ai;

import com.eventora.ai.AiModelException.Kind;
import com.eventora.config.AiProperties;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Google Gemini, through its REST API ({@code models/{model}:generateContent}), asked for a JSON
 * answer that follows a schema. The key goes in the {@code x-goog-api-key} header.
 *
 * <p>The model is left alone for a while after a failure, so a quota that is used up or an outage
 * doesn't slow every request: after Google's 429 until the time Google gives (or {@code coolDown}),
 * after a network error, a timeout or a refusal for {@code coolDown}. Until then {@link #availability()}
 * says so and nothing is sent. This is per server and in memory.
 */
@Component
public class GeminiModel {

    private static final Logger log = LoggerFactory.getLogger(GeminiModel.class);
    /** The longest Google's own wait is believed, so the model is tried again at least hourly. */
    private static final Duration MAX_WAIT = Duration.ofHours(1);
    private static final Pattern SECONDS = Pattern.compile("(\\d{1,6})(?:\\.\\d+)?s");

    public enum Availability { READY, NOT_CONFIGURED, QUOTA_USED, UNAVAILABLE }

    private final AiProperties properties;
    private final JsonMapper json;
    private final Clock clock;
    private final HttpClient http;
    private volatile Instant quotaUntil = Instant.MIN;
    private volatile Instant unavailableUntil = Instant.MIN;

    public GeminiModel(AiProperties properties, JsonMapper json, Clock clock) {
        this.properties = properties;
        this.json = json;
        this.clock = clock;
        this.http = HttpClient.newBuilder()
                .connectTimeout(properties.timeout())
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    public boolean configured() {
        return properties.configured();
    }

    public Availability availability() {
        if (!configured()) {
            return Availability.NOT_CONFIGURED;
        }
        Instant now = clock.instant();
        if (now.isBefore(quotaUntil)) {
            return Availability.QUOTA_USED;
        }
        return now.isBefore(unavailableUntil) ? Availability.UNAVAILABLE : Availability.READY;
    }

    /** Until when Google's own limit is believed reached; only meaningful while {@link #availability()} is QUOTA_USED. */
    public Instant quotaUntil() {
        return quotaUntil;
    }

    /** Asks the model and returns the JSON text it wrote. */
    public String ask(AiPrompt prompt) throws AiModelException {
        if (!configured()) {
            throw new AiModelException(Kind.UNAVAILABLE, "No Gemini key is set");
        }
        HttpRequest request = HttpRequest.newBuilder(endpoint())
                .timeout(properties.timeout())
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("x-goog-api-key", properties.geminiKey())
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body(prompt)), StandardCharsets.UTF_8))
                .build();
        HttpResponse<String> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (IOException e) {
            unavailable("could not be reached (" + e.getClass().getSimpleName() + ")");
            throw new AiModelException(Kind.UNAVAILABLE, "Gemini could not be reached", null, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AiModelException(Kind.UNAVAILABLE, "The Gemini call was interrupted", null, e);
        }
        int status = response.statusCode();
        if (status == 429) {
            Duration wait = retryAfter(response);
            quotaUntil = clock.instant().plus(wait);
            log.warn("Gemini's limit is reached; the assistant answers without it for {}s", wait.toSeconds());
            throw new AiModelException(Kind.QUOTA, "Gemini's limit is reached", wait, null);
        }
        if (status != 200) {
            unavailable("answered HTTP " + status + ": " + errorMessage(response.body()));
            throw new AiModelException(Kind.UNAVAILABLE, "Gemini answered HTTP " + status);
        }
        return answerText(response.body());
    }

    URI endpoint() {
        String base = properties.baseUrl().toString().replaceAll("/+$", "");
        return URI.create(base + "/v1beta/models/" + URLEncoder.encode(properties.model(), StandardCharsets.UTF_8)
                + ":generateContent");
    }

    /** The request body: rules, conversation, and a JSON answer that follows the schema. */
    static Map<String, Object> body(AiPrompt prompt) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("systemInstruction", Map.of("parts", List.of(Map.of("text", prompt.system()))));
        List<Map<String, Object>> contents = new ArrayList<>();
        for (AiPrompt.Turn turn : prompt.turns()) {
            contents.add(Map.of("role", turn.fromCustomer() ? "user" : "model", "parts", List.of(Map.of("text", turn.text()))));
        }
        body.put("contents", contents);
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("responseMimeType", "application/json");
        config.put("responseJsonSchema", prompt.schema());
        config.put("temperature", 0.7);
        config.put("maxOutputTokens", 8192);
        body.put("generationConfig", config);
        return body;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GenerateResponse(List<Candidate> candidates) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Candidate(Content content, String finishReason) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Content(List<Part> parts) {
    }

    /** {@code thought} parts are the model's own reasoning, not its answer. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    record Part(String text, Boolean thought) {
    }

    /** The answer's text: the first candidate's parts, without its reasoning. */
    String answerText(String body) throws AiModelException {
        GenerateResponse parsed;
        try {
            parsed = json.readValue(body, GenerateResponse.class);
        } catch (RuntimeException e) {
            throw new AiModelException(Kind.BAD_RESPONSE, "Gemini's reply is not JSON", null, e);
        }
        if (parsed == null || parsed.candidates() == null || parsed.candidates().isEmpty()) {
            // No candidate: the prompt itself was blocked.
            throw new AiModelException(Kind.BAD_RESPONSE, "Gemini sent no answer");
        }
        Candidate first = parsed.candidates().getFirst();
        if (first == null || first.content() == null || first.content().parts() == null) {
            throw new AiModelException(Kind.BAD_RESPONSE, "Gemini's answer is empty ("
                    + (first == null ? "no candidate" : first.finishReason()) + ")");
        }
        StringBuilder text = new StringBuilder();
        for (Part part : first.content().parts()) {
            if (part != null && part.text() != null && !Boolean.TRUE.equals(part.thought())) {
                text.append(part.text());
            }
        }
        if (text.isEmpty()) {
            throw new AiModelException(Kind.BAD_RESPONSE, "Gemini's answer has no text (" + first.finishReason() + ")");
        }
        if (first.finishReason() != null && !"STOP".equals(first.finishReason())) {
            throw new AiModelException(Kind.BAD_RESPONSE, "Gemini's answer was cut short (" + first.finishReason() + ")");
        }
        return text.toString();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record ErrorBody(ErrorInfo error) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record ErrorInfo(String message, String status, List<Map<String, Object>> details) {
    }

    /** {@code Retry-After} in seconds, else the RetryInfo delay in Google's error ("37s"), else {@code coolDown}. */
    Duration retryAfter(HttpResponse<String> response) {
        Duration wait = response.headers().firstValue("Retry-After").map(GeminiModel::seconds).orElse(null);
        if (wait == null) {
            ErrorInfo error = error(response.body());
            if (error != null && error.details() != null) {
                wait = error.details().stream()
                        .filter(Objects::nonNull)
                        .map(d -> d.get("retryDelay"))
                        .filter(String.class::isInstance)
                        .map(d -> seconds((String) d))
                        .filter(Objects::nonNull)
                        .findFirst().orElse(null);
            }
        }
        if (wait == null || wait.isZero() || wait.isNegative()) {
            return properties.coolDown();
        }
        return wait.compareTo(MAX_WAIT) > 0 ? MAX_WAIT : wait;
    }

    private static Duration seconds(String text) {
        String value = text.strip();
        if (value.matches("\\d{1,6}")) {
            return Duration.ofSeconds(Long.parseLong(value));
        }
        Matcher m = SECONDS.matcher(value);
        // Rounded up, so the wait is never shorter than Google asked.
        return m.matches() ? Duration.ofSeconds(Long.parseLong(m.group(1)) + (value.contains(".") ? 1 : 0)) : null;
    }

    private ErrorInfo error(String body) {
        try {
            ErrorBody parsed = json.readValue(body, ErrorBody.class);
            return parsed == null ? null : parsed.error();
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Google's own explanation, short and on one line, for the log. It never contains the key. */
    private String errorMessage(String body) {
        ErrorInfo error = error(body);
        String message = error == null || error.message() == null ? "(no details)" : error.message();
        message = message.replaceAll("\\s+", " ").strip();
        return message.length() > 300 ? message.substring(0, 300) + "…" : message;
    }

    private void unavailable(String why) {
        unavailableUntil = clock.instant().plus(properties.coolDown());
        log.warn("Gemini {}; the assistant answers without it for {}s", why, properties.coolDown().toSeconds());
    }
}
