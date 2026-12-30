package com.eventora.geocoding;

import static com.eventora.geocoding.GeocodingConfig.sendsTheGenericUserAgentToPublicNominatim;
import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.config.GeocodingProperties;
import java.net.URI;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.json.JsonMapper;

/** The warning at start-up when public Nominatim would get the same User-Agent from every installation. */
@ExtendWith(OutputCaptureExtension.class)
class GeocodingConfigTest {

    private static GeocodingProperties props(boolean enabled, String url, String userAgent) {
        return new GeocodingProperties(enabled, url == null ? null : URI.create(url), userAgent, "in",
                null, null, null);
    }

    @Test
    void warnsWhenPublicNominatimGetsTheGenericUserAgent() {
        assertThat(sendsTheGenericUserAgentToPublicNominatim(props(true, null, null))).as("all defaults").isTrue();
        assertThat(sendsTheGenericUserAgentToPublicNominatim(props(true, null, "  "))).as("blank").isTrue();
        assertThat(sendsTheGenericUserAgentToPublicNominatim(
                props(true, "https://NOMINATIM.openstreetmap.org/search", GeocodingProperties.DEFAULT_USER_AGENT)))
                .as("the default written out, host in capitals").isTrue();
    }

    @Test
    void staysQuietOtherwise() {
        assertThat(sendsTheGenericUserAgentToPublicNominatim(props(false, null, null))).as("geocoding off").isFalse();
        assertThat(sendsTheGenericUserAgentToPublicNominatim(
                props(true, null, "Example Events/2.0 (https://events.example.org)"))).as("its own name").isFalse();
        assertThat(sendsTheGenericUserAgentToPublicNominatim(props(true, "http://localhost:8088/search", null)))
                .as("a self-hosted copy").isFalse();
        assertThat(sendsTheGenericUserAgentToPublicNominatim(
                props(true, "https://nominatim.openstreetmap.org.example.net/search", null)))
                .as("another host that only starts the same").isFalse();
    }

    @Test
    void theWarningSaysWhatToSet(CapturedOutput output) {
        new GeocodingConfig().geocoder(props(true, null, null), JsonMapper.builder().build());

        assertThat(output.getOut()).contains("WARN", "EVENTORA_GEOCODING_USER_AGENT", "usage policy",
                GeocodingProperties.DEFAULT_USER_AGENT);
    }

    @Test
    void noWarningWithItsOwnUserAgent(CapturedOutput output) {
        new GeocodingConfig().geocoder(props(true, null, "Example Events/2.0 (https://events.example.org)"),
                JsonMapper.builder().build());

        assertThat(output.getOut()).doesNotContain("EVENTORA_GEOCODING_USER_AGENT");
    }
}
