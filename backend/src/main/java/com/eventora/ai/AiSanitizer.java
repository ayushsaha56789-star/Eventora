package com.eventora.ai;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Text rules on both sides of the model: what the customer or a vendor wrote is cleaned before it
 * is sent (contact details taken out, the prompt's own tags removed), and what the model wrote is
 * cleaned before it is shown (no links, e-mail addresses or phone numbers, one line or short
 * paragraphs, no markdown, cut to a length on a word boundary).
 */
final class AiSanitizer {

    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    /**
     * A run of digits (any script) with up to two spaces, dots, dashes, slashes or brackets between
     * them, and a leading + or bracket; a phone number when it has {@link #PHONE_DIGITS} digits or
     * more. Two numbers side by side count as one: better a long order number hidden than a phone
     * number sent.
     */
    private static final Pattern DIGITS = Pattern.compile("[+(]{0,2}\\p{Nd}(?:[ .\\-/()]{0,2}\\p{Nd})*");
    private static final int PHONE_DIGITS = 10;
    private static final Pattern LINK = Pattern.compile("(?i)\\b(?:https?://|www\\.)\\S+");
    private static final Pattern CUSTOMER_TAG = Pattern.compile("(?i)</?\\s*customer\\s*>");
    private static final Pattern CONTROL = Pattern.compile("[\\p{Cntrl}&&[^\n\t]]");
    private static final Pattern BULLET = Pattern.compile("(?m)^[ \t]*(?:[*\\-•]|\\d{1,2}[.)])[ \t]+");
    private static final Pattern HEADING = Pattern.compile("(?m)^[ \t]*#{1,6}[ \t]*");
    private static final Pattern EMPHASIS = Pattern.compile("\\*\\*|__|`+|(?<![\\w*])\\*(?=\\S)|(?<=\\S)\\*(?![\\w*])");
    private static final Pattern SPACES = Pattern.compile("\\s+");

    private AiSanitizer() {
    }

    /** The customer's text as the model may see it: no e-mail addresses or phone numbers, no prompt tags. */
    static String forModel(String text) {
        if (text == null) {
            return "";
        }
        String out = CUSTOMER_TAG.matcher(text).replaceAll(" ");
        out = EMAIL.matcher(out).replaceAll("[email]");
        return CONTROL.matcher(phones(out, "[phone]")).replaceAll(" ").strip();
    }

    /** {@code text} with each phone number replaced by {@code with}. */
    private static String phones(String text, String with) {
        Matcher m = DIGITS.matcher(text);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            long digits = m.group().codePoints().filter(Character::isDigit).count();
            m.appendReplacement(sb, digits >= PHONE_DIGITS ? with : Matcher.quoteReplacement(m.group()));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /**
     * The model's text without links, e-mail addresses or phone numbers. Customers reach vendors
     * through Eventora, so an answer never points elsewhere, even if a vendor's tagline asked it to.
     */
    private static String withoutContacts(String text) {
        String out = LINK.matcher(text).replaceAll("");
        out = EMAIL.matcher(out).replaceAll("");
        return phones(out, "");
    }

    /** One line of the model's text, at most {@code max} characters; null when nothing is left. */
    static String line(String text, int max) {
        if (text == null) {
            return null;
        }
        String out = BULLET.matcher(text).replaceAll("");
        out = EMPHASIS.matcher(HEADING.matcher(withoutContacts(out)).replaceAll("")).replaceAll("");
        out = SPACES.matcher(out).replaceAll(" ").strip();
        return out.isEmpty() ? null : cut(out, max);
    }

    /** Up to {@code count} distinct lines (ignoring case), each cut to {@code max}. */
    static List<String> lines(List<String> texts, int max, int count) {
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        if (texts != null) {
            for (String t : texts) {
                String l = line(t, max);
                if (l != null && seen.add(l.toLowerCase(Locale.ROOT))) {
                    out.add(l);
                    if (out.size() == count) {
                        break;
                    }
                }
            }
        }
        return List.copyOf(out);
    }

    /**
     * A chat reply: paragraphs and list items kept as lines (items start with "• "), markdown taken
     * out, at most {@code max} characters. Null when nothing is left.
     */
    static String reply(String text, int max) {
        if (text == null) {
            return null;
        }
        String out = CONTROL.matcher(text.replace("\r\n", "\n").replace('\r', '\n')).replaceAll(" ");
        out = HEADING.matcher(out).replaceAll("");
        out = BULLET.matcher(out).replaceAll("• ");
        out = withoutContacts(out);
        out = EMPHASIS.matcher(out).replaceAll("");
        List<String> kept = new ArrayList<>();
        for (String l : out.split("\n", -1)) {
            String s = l.replaceAll("[ \t]+", " ").strip();
            // At most one empty line in a row, none at the start.
            if (!s.isEmpty() || (!kept.isEmpty() && !kept.getLast().isEmpty())) {
                kept.add(s);
            }
        }
        while (!kept.isEmpty() && kept.getLast().isEmpty()) {
            kept.removeLast();
        }
        String joined = String.join("\n", kept);
        return joined.isEmpty() ? null : cut(joined, max);
    }

    /** A conversation's title from its first question: one line, at most {@code max} characters. */
    static String title(String text, int max) {
        String out = text == null ? "" : SPACES.matcher(CONTROL.matcher(text).replaceAll(" ")).replaceAll(" ").strip();
        return out.isEmpty() ? "…" : cut(out, max);
    }

    /** {@code text} if it fits, else cut at the last space that leaves room for "…". */
    static String cut(String text, int max) {
        if (text.length() <= max) {
            return text;
        }
        int end = max - 1;
        if (Character.isHighSurrogate(text.charAt(end - 1))) {
            end--;
        }
        int space = text.lastIndexOf(' ', end);
        int newline = text.lastIndexOf('\n', end);
        int at = Math.max(space, newline);
        if (at >= max / 2) {
            end = at;
        }
        return text.substring(0, end).stripTrailing() + "…";
    }
}
