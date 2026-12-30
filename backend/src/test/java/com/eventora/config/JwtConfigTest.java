package com.eventora.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.Properties;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtValidationException;

/** Startup rules for the JWT secret, and the claim checks done on every incoming token. */
class JwtConfigTest {

    private static final String GOOD_SECRET = "unit-test-secret-that-is-at-least-32-bytes";

    private final JwtConfig config = new JwtConfig();

    @Test
    void refusesToStartWithoutASecretUnlessGeneratedSecretsAreAllowed() {
        assertThatThrownBy(() -> config.jwtSigningKey(props("", false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("EVENTORA_JWT_SECRET is not set");
        assertThatThrownBy(() -> config.jwtSigningKey(props(null, false)))
                .isInstanceOf(IllegalStateException.class);

        SecretKey generated = config.jwtSigningKey(props("  ", true));
        assertThat(generated.getEncoded()).hasSize(48);
        assertThat(config.jwtSigningKey(props("", true)).getEncoded())
                .as("each start gets a fresh random key").isNotEqualTo(generated.getEncoded());
    }

    @Test
    void refusesShortSecrets() {
        assertThatThrownBy(() -> config.jwtSigningKey(props("too-short", false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32 bytes");
        assertThat(config.jwtSigningKey(props(GOOD_SECRET, false)).getAlgorithm()).isEqualTo("HmacSHA256");
    }

    @Test
    void productionProfileNeverAllowsGeneratedSecretsOrDemoData() throws Exception {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application-prod.yml"));
        Properties prod = yaml.getObject();
        assertThat(prod).isNotNull();
        assertThat(prod.getProperty("eventora.jwt.allow-generated-secret")).isEqualTo("false");
        assertThat(prod.getProperty("eventora.demo-data.enabled")).isEqualTo("false");
        assertThat(prod.getProperty("springdoc.swagger-ui.enabled")).isEqualTo("false");
    }

    @Test
    void decoderRejectsWrongIssuerNonNumericSubjectAndUnknownRole() {
        JwtProperties properties = props(GOOD_SECRET, false);
        SecretKey key = config.jwtSigningKey(properties);
        JwtEncoder encoder = config.jwtEncoder(key);
        JwtDecoder decoder = config.jwtDecoder(key, properties);

        assertThat(decoder.decode(token(encoder, "eventora", "42", "CUSTOMER")).getSubject()).isEqualTo("42");

        assertThatThrownBy(() -> decoder.decode(token(encoder, "someone-else", "42", "CUSTOMER")))
                .isInstanceOf(JwtValidationException.class);
        assertThatThrownBy(() -> decoder.decode(token(encoder, "eventora", "admin", "CUSTOMER")))
                .isInstanceOf(JwtValidationException.class);
        assertThatThrownBy(() -> decoder.decode(token(encoder, "eventora", "42", "ROOT")))
                .isInstanceOf(JwtValidationException.class);
    }

    @Test
    void decoderRejectsTokensWithoutAnExpiryTime() {
        JwtProperties properties = props(GOOD_SECRET, false);
        SecretKey key = config.jwtSigningKey(properties);
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("eventora")
                .subject("42")
                .issuedAt(Instant.now())
                .claim("role", "CUSTOMER")
                .build();
        String forever = config.jwtEncoder(key)
                .encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();

        assertThatThrownBy(() -> config.jwtDecoder(key, properties).decode(forever))
                .isInstanceOf(JwtValidationException.class);
    }

    private static JwtProperties props(String secret, boolean allowGenerated) {
        return new JwtProperties(secret, Duration.ofHours(8), "eventora", allowGenerated);
    }

    private static String token(JwtEncoder encoder, String issuer, String subject, String role) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(issuer)
                .subject(subject)
                .issuedAt(now)
                .expiresAt(now.plusSeconds(600))
                .claim("role", role)
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }
}
