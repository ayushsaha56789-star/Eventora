package com.eventora.ai;

import com.eventora.ai.AiModelException.Kind;
import com.eventora.config.AiProperties;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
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
 * <p>The model is left alone for a while after a failure that is Google's or the setup's, so a
 * quota that is used up or an outage doesn't slow every request: after Google's 429 until the time
 * Google gives (or {@code coolDown}, and at most {@link #MAX_WAIT}), and for {@code coolDown} after a
 * network error, a 5xx, or a 401, 403 or 404 (a wrong key or model). Until then
 * {@link #availability()} says so and nothing is sent. A timeout or another refusal is about one
 * request, so it doesn't pause the model for everyone. This is per server and in memory.
 *
 * <p>{@code eventora.ai.timeout} covers the whole call, the reply's body included, and a reply over
 * {@link #MAX_REPLY_BYTES} is dropped without being read further.
 */
@Component
public class GeminiModel {

    private static final Logger log = LoggerFactory.getLogger(GeminiModel.class);
    /** The longest Google's own wait is believed, so a pause can't keep the assistant off for long. */
    static final Duration MAX_WAIT = Duration.ofMinutes(15);
    /** Far more than the longest answer (8,192 tokens is about 32 KB of text). */
    static final int MAX_REPLY_BYTES = 256 * 1024;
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
        Duration timeout = properties.timeout();
        HttpRequest request = HttpRequest.newBuilder(endpoint())
                .timeout(timeout)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("x-goog-api-key", properties.geminiKey())
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body(prompt)), StandardCharsets.UTF_8))
                .build();
        CompletableFuture<HttpResponse<byte[]>> call =
                http.sendAsync(request, info -> new LimitedBody(MAX_REPLY_BYTES));
        HttpResponse<byte[]> response;
        try {
            // The request's own timeout ends when the headers arrive; this one also covers the body.
            response = call.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            call.cancel(true);
            throw timedOut(e);
        } catch (ExecutionException e) {
            Throwable cause = cause(e);
            if (cause instanceof HttpTimeoutException) {
                throw timedOut(cause);
            }
            if (cause instanceof TooLarge) {
                log.warn("Gemini sent a reply over {} bytes; it was dropped", MAX_REPLY_BYTES);
                throw new AiModelException(Kind.BAD_RESPONSE, "Gemini's reply is too big", null, cause);
            }
            unavailable("could not be reached (" + cause.getClass().getSimpleName() + ")");
            throw new AiModelException(Kind.UNAVAILABLE, "Gemini could not be reached", null, cause);
        } catch (InterruptedException e) {
            call.cancel(true);
            Thread.currentThread().interrupt();
            throw new AiModelException(Kind.UNAVAILABLE, "The Gemini call was interrupted", null, e);
        }
        int status = response.statusCode();
        String body = new String(response.body(), StandardCharsets.UTF_8);
        if (status == 429) {
            Duration wait = retryAfter(response.headers().firstValue("Retry-After").orElse(null), body);
            quotaUntil = clock.instant().plus(wait);
            log.warn("Gemini's limit is reached; the assistant answers without it for {}s", wait.toSeconds());
            throw new AiModelException(Kind.QUOTA, "Gemini's limit is reached", wait, null);
        }
        if (status >= 500 || status == 401 || status == 403 || status == 404) {
            unavailable("answered HTTP " + status + ": " + errorMessage(body));
            throw new AiModelException(Kind.UNAVAILABLE, "Gemini answered HTTP " + status);
        }
        if (status != 200) {
            // About this request only (such as a 400), so the model isn't paused for everyone.
            log.warn("Gemini refused a request with HTTP {}: {}", status, errorMessage(body));
            throw new AiModelException(Kind.BAD_RESPONSE, "Gemini answered HTTP " + status, null, null, false);
        }
        return answerText(body);
    }

    private static Throwable cause(ExecutionException e) {
        Throwable cause = e.getCause() == null ? e : e.getCause();
        while (cause instanceof CompletionException && cause.getCause() != null) {
            cause = cause.getCause();
        }
        return cause;
    }

    private AiModelException timedOut(Throwable cause) {
        log.info("Gemini didn't answer within {}s", properties.timeout().toSeconds());
        return new AiModelException(Kind.TIMEOUT, "Gemini didn't answer in time", null, cause);
    }

    /** A reply over the size it may have. */
    static final class TooLarge extends IOException {

        TooLarge(int max) {
            super("The reply is over " + max + " bytes");
        }
    }

    /** Collects a reply's body up to {@code max} bytes; a longer one is cut off with {@link TooLarge}. */
    static final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {

        private final int max;
        private final CompletableFuture<byte[]> result = new CompletableFuture<>();
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private Flow.Subscription subscription;

        LimitedBody(int max) {
            this.max = max;
        }

        @Override
        public CompletionStage<byte[]> getBody() {
            return result;
        }

        @Override
        public void onSubscribe(Flow.Subscription subscription) {
            this.subscription = subscription;
            subscription.request(Long.MAX_VALUE);
        }

        @Override
        public void onNext(List<ByteBuffer> items) {
            if (result.isDone()) {
                return;
            }
            for (ByteBuffer item : items) {
                if (bytes.size() + item.remaining() > max) {
                    subscription.cancel();
                    result.completeExceptionally(new TooLarge(max));
                    return;
                }
                byte[] chunk = new byte[item.remaining()];
                item.get(chunk);
                bytes.writeBytes(chunk);
            }
        }

        @Override
        public void onError(Throwable error) {
            result.completeExceptionally(error);
        }

        @Override
        public void onComplete() {
            result.complete(bytes.toByteArray());
        }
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

    /**
     * {@code Retry-After} in seconds, else the RetryInfo delay in Google's error ("37s"), else
     * {@code coolDown}; at most {@link #MAX_WAIT}.
     */
    Duration retryAfter(String header, String body) {
        Duration wait = header == null ? null : seconds(header);
        if (wait == null) {
            ErrorInfo error = error(body);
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
