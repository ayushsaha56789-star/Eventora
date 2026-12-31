package com.eventora.common.validation;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PlainTextTest {

    private static boolean plain(String text) {
        return PlainText.Validator.isPlain(text, true);
    }

    private static boolean oneLine(String text) {
        return PlainText.Validator.isPlain(text, false);
    }

    @Test
    void ordinaryTextInEnglishAndHindiIsAllowed() {
        assertThat(plain("Can you do a pastel theme? ₹25,000 is fine.")).isTrue();
        assertThat(plain("क्या आप शाम 6 बजे आ सकते हैं?")).isTrue();
        assertThat(plain("See you then 🎉👍🏽")).isTrue();
        assertThat(plain(null)).isTrue();
        assertThat(plain("")).isTrue();
    }

    @Test
    void joinersAndDirectionMarksAreAllowed() {
        // ZWJ and ZWNJ shape Hindi conjuncts and emoji; LRM and RLM only nudge mixed text.
        assertThat(plain("क्\u200Dष")).isTrue();
        assertThat(plain("क्\u200Cष")).isTrue();
        assertThat(plain("👩\u200D👩\u200D👧")).isTrue();
        assertThat(plain("abc\u200E123\u200F")).isTrue();
    }

    @Test
    void lineBreaksAndTabsAreAllowedOnlyWhereTheFieldHasLines() {
        assertThat(plain("Line one\nLine two\r\n\tIndented")).isTrue();
        assertThat(oneLine("UPI\tref")).isTrue();
        assertThat(oneLine("UPI\nref")).isFalse();
        assertThat(oneLine("UPI\rref")).isFalse();
        // The Unicode line and paragraph separators break a line too.
        assertThat(plain("Line one Line two Next")).isTrue();
        assertThat(oneLine("UPI ref")).isFalse();
        assertThat(oneLine("UPI ref")).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "\u202A", "\u202B", "\u202C", "\u202D", "\u202E", // bidi embeddings and overrides
            "\u2066", "\u2067", "\u2068", "\u2069", // bidi isolates
            "\u200B", "\u2060", "\u2061", "\u2062", "\u2063", "\u2064", "\uFEFF", // invisible
            "\u0000", "\u0007", "\u001B", "\u007F", "\u0085", "\u009F" // control characters
    })
    void bidiControlsInvisibleCharactersAndControlCharactersAreRefused(String bad) {
        assertThat(plain("Ref " + bad + "1234")).isFalse();
        assertThat(oneLine("Ref " + bad + "1234")).isFalse();
    }

    @Test
    void theMessageIsTheOneTheFrontendLooksFor() {
        // frontend/src/app/core/api/api-error.ts (HIDDEN_CHARACTERS_MESSAGE) shows errors.HIDDEN_CHARACTERS for it.
        assertThat(PlainText.MESSAGE).isEqualTo("Remove the control or hidden formatting characters from this text.");
    }

    @Test
    void halfASurrogatePairIsRefused() {
        assertThat(plain("smile \uD83D")).isFalse();
        assertThat(plain("\uDE00 smile")).isFalse();
        assertThat(plain("\uD83D\uD83D\uDE00")).isFalse();
        assertThat(plain("\uD83D\uDE00")).isTrue();
    }
}
