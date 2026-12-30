package com.eventora.common.text;

import java.text.BreakIterator;
import java.util.Locale;

/** Shortens text for a preview (a notification, an email subject) without breaking a character. */
public final class TextCut {

    private TextCut() {
    }

    /**
     * The text if it has at most {@code max} chars. Otherwise its start and "…", at most {@code max}
     * chars in all. It cuts between characters as a reader sees them (grapheme clusters), so it never
     * leaves half of an emoji's surrogate pair, a Hindi letter without its vowel sign, or part of an
     * emoji sequence joined with ZWJ. A single cluster longer than the room is cut between code points.
     */
    public static String cut(String text, int max) {
        if (text == null || text.length() <= max) {
            return text;
        }
        if (max < 1) {
            throw new IllegalArgumentException("max must be at least 1: " + max);
        }
        int room = max - 1;
        if (room == 0) {
            return "…";
        }
        BreakIterator graphemes = BreakIterator.getCharacterInstance(Locale.ROOT);
        graphemes.setText(text);
        int end = graphemes.isBoundary(room) ? room : graphemes.preceding(room);
        if (end <= 0) {
            end = room;
            if (Character.isLowSurrogate(text.charAt(end)) && Character.isHighSurrogate(text.charAt(end - 1))) {
                end--;
            }
        }
        return text.substring(0, end) + "…";
    }
}
