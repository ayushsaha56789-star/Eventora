package com.eventora.guest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class PhonesTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "9876543210        | 919876543210",
            "98765 43210       | 919876543210",
            "(98765) 43-210    | 919876543210",
            "098765 43210      | 919876543210",
            "91 98765 43210    | 919876543210",
            "+91 98765 43210   | 919876543210",
            "+91-6123-456-789  | 916123456789",
            "0091 98765 43210  | 919876543210",
            "+44 20 7946 0958  | 442079460958",
            "0044 20 7946 0958 | 442079460958",
            "+1 (415) 555-0100 | 14155550100",
            "+65 6123 4567     | 6561234567"
    })
    void numbersBecomeDigitsWithTheCountryCode(String typed, String expected) {
        assertThat(Phones.normalise(typed)).isEqualTo(expected);
    }

    @Test
    void blankIsNoNumber() {
        assertThat(Phones.normalise(null)).isNull();
        assertThat(Phones.normalise("   ")).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "12345",              // too short
            "5876543210",         // not an Indian mobile (starts with 5)
            "020 2345 6789",      // an Indian landline without the country code
            "+91 5876543210",     // +91 but not a mobile
            "+91 98765 4321",     // +91 with 9 digits
            "+0 1234 5678",       // country codes do not start with 0
            "+1234567",           // 7 digits
            "+1234567890123456",  // 16 digits
            "98765abc10",
            "+91 98765 43210 ext 2",
            "++919876543210",
            "९८७६५४३२१०"          // Devanagari digits are not accepted
    })
    void otherInputIsRefused(String typed) {
        assertThatThrownBy(() -> Phones.normalise(typed))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(Phones.INVALID);
    }

    @Test
    void tokensAreLongRandomAndUrlSafe() {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < 200; i++) {
            String token = RsvpTokens.next();
            assertThat(token).hasSize(43).matches("[A-Za-z0-9_-]+");
            assertThat(RsvpTokens.wellFormed(token)).isTrue();
            seen.add(token);
        }
        assertThat(seen).hasSize(200);
        assertThat(RsvpTokens.wellFormed("short")).isFalse();
        assertThat(RsvpTokens.wellFormed("a".repeat(42) + "=")).isFalse();
        assertThat(RsvpTokens.wellFormed(null)).isFalse();
    }
}
