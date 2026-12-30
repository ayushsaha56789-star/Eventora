package com.eventora.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/** The AI settings: Google's https address by default, never plain http to another machine. */
class AiPropertiesTest {

    private static AiProperties at(String baseUrl) {
        return new AiProperties("key", null, baseUrl == null ? null : URI.create(baseUrl), null, null, null, null, null);
    }

    @Test
    void defaultsToGooglesAddressAndATwentySecondWait() {
        AiProperties defaults = at(null);
        assertThat(defaults.baseUrl()).isEqualTo(AiProperties.GEMINI);
        assertThat(defaults.timeout()).isEqualTo(Duration.ofSeconds(20));
        assertThat(defaults.model()).isEqualTo(AiProperties.DEFAULT_MODEL);
        assertThat(defaults.toString()).doesNotContain("key=key").contains("(set)");
    }

    @Test
    void theKeyIsOnlySentOverHttpsOrToThisMachine() {
        assertThat(at("https://gemini-proxy.example.com/").baseUrl().getHost()).isEqualTo("gemini-proxy.example.com");
        assertThat(at("http://localhost:8089/").baseUrl().getPort()).isEqualTo(8089);
        assertThat(at("http://127.0.0.1:8089/").baseUrl().getPort()).isEqualTo(8089);
        assertThat(at("http://[::1]:8089/").baseUrl().getPort()).isEqualTo(8089);

        for (String refused : new String[] {"http://generativelanguage.googleapis.com", "http://10.0.0.5:8080/",
                "ftp://localhost/", "localhost:8089"}) {
            assertThatThrownBy(() -> at(refused))
                    .as(refused)
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("eventora.ai.base-url must be an https address");
        }
    }
}
