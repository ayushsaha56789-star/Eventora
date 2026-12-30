package com.eventora.common.text;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class TextCutTest {

    @Test
    void shortTextIsKeptAsItIs() {
        assertThat(TextCut.cut(null, 5)).isNull();
        assertThat(TextCut.cut("", 5)).isEmpty();
        assertThat(TextCut.cut("hello", 5)).isEqualTo("hello");
    }

    @Test
    void longTextIsCutWithAnEllipsisWithinTheLimit() {
        assertThat(TextCut.cut("hello world", 6)).isEqualTo("hello…");
        assertThat(TextCut.cut("hello world", 1)).isEqualTo("…");
        assertThatThrownBy(() -> TextCut.cut("hello", 0)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void anEmojiIsNeverCutInHalf() {
        // "ab😀cd": the emoji is two chars (a surrogate pair) at index 2 and 3.
        assertThat(TextCut.cut("ab😀cd", 4)).isEqualTo("ab…");
        assertThat(TextCut.cut("ab😀cd", 5)).isEqualTo("ab😀…");
    }

    @Test
    void anEmojiSequenceJoinedWithZwjStaysWhole() {
        // Woman, ZWJ, woman, ZWJ, girl: 8 chars, one family emoji.
        String family = "👩‍👩‍👧";
        String text = "Hi " + family + " there";
        assertThat(TextCut.cut(text, 8)).isEqualTo("Hi …");
        assertThat(TextCut.cut(text, 3 + family.length() + 1)).isEqualTo("Hi " + family + "…");
    }

    @Test
    void aHindiLetterKeepsItsVowelSign() {
        // "abcकीdefgh": की is क (index 3) and its vowel sign ी (index 4). Cutting after 4 chars would
        // leave क without it.
        String text = "abcकीdefgh";
        assertThat(TextCut.cut(text, 5)).isEqualTo("abc…");
        assertThat(TextCut.cut(text, 6)).isEqualTo("abcकी…");
    }

    @Test
    void aSingleClusterLongerThanTheRoomIsCutBetweenCodePoints() {
        // A rainbow flag: white flag, variation selector, ZWJ, rainbow. 6 chars, one cluster.
        String flag = "🏳️‍🌈";
        assertThat(TextCut.cut(flag + flag, 4)).isEqualTo("🏳️…");
        // Never between the two halves of a surrogate pair, even then.
        assertThat(TextCut.cut(flag + flag, 2)).isEqualTo("…");
    }
}
