package com.eventora.calendar;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;

/**
 * Writes an iCalendar (RFC 5545) file that Google Calendar, Outlook and Apple Calendar can import.
 * Lines end in CRLF and are folded at 75 octets; text is escaped; times are written in UTC.
 * Nothing here talks to a calendar service: the file is downloaded and imported by the user.
 */
public final class IcsWriter {

    static final int MAX_OCTETS = 75;

    private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
            .withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE = DateTimeFormatter.BASIC_ISO_DATE;

    private final StringBuilder out = new StringBuilder();
    private final String stamp;
    private boolean finished;

    /** {@code stamp} is when the file was made; every entry carries it as DTSTAMP. */
    public IcsWriter(String calendarName, Instant stamp) {
        this.stamp = UTC.format(stamp);
        line("BEGIN:VCALENDAR");
        line("VERSION:2.0");
        line("PRODID:-//Eventora//Event planner//EN");
        line("CALSCALE:GREGORIAN");
        line("METHOD:PUBLISH");
        text("X-WR-CALNAME", calendarName);
    }

    /** What an entry says. {@code free} entries (reminders) do not show the user as busy. */
    public record Details(String summary, String description, String location, boolean free) {
    }

    /** An entry at a time, from {@code start} up to {@code end}. */
    public IcsWriter timed(String uid, Instant start, Instant end, Details details) {
        if (!end.isAfter(start)) {
            throw new IllegalArgumentException("An entry must end after it starts.");
        }
        begin(uid);
        line("DTSTART:" + UTC.format(start));
        line("DTEND:" + UTC.format(end));
        return end(details);
    }

    /** An entry for whole days, from {@code first} to {@code last} (both included). */
    public IcsWriter allDay(String uid, LocalDate first, LocalDate last, Details details) {
        if (last.isBefore(first)) {
            throw new IllegalArgumentException("An entry cannot end before it starts.");
        }
        begin(uid);
        line("DTSTART;VALUE=DATE:" + DATE.format(first));
        line("DTEND;VALUE=DATE:" + DATE.format(last.plusDays(1)));
        return end(details);
    }

    public String finish() {
        if (!finished) {
            line("END:VCALENDAR");
            finished = true;
        }
        return out.toString();
    }

    private void begin(String uid) {
        if (finished) {
            throw new IllegalStateException("The calendar is already finished.");
        }
        line("BEGIN:VEVENT");
        text("UID", uid);
        line("DTSTAMP:" + stamp);
    }

    private IcsWriter end(Details details) {
        text("SUMMARY", details.summary());
        text("DESCRIPTION", details.description());
        text("LOCATION", details.location());
        line("TRANSP:" + (details.free() ? "TRANSPARENT" : "OPAQUE"));
        line("END:VEVENT");
        return this;
    }

    private void text(String name, String value) {
        if (value != null && !value.isBlank()) {
            line(name + ":" + escape(value.strip()));
        }
    }

    private void line(String content) {
        out.append(fold(content)).append("\r\n");
    }

    /**
     * Escapes a TEXT value: backslash, semicolon and comma get a backslash, line breaks become
     * {@code \n}, and other control characters (not allowed in TEXT) become spaces.
     */
    static String escape(String value) {
        String text = value.replace("\r\n", "\n").replace('\r', '\n');
        StringBuilder sb = new StringBuilder(text.length() + 8);
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            switch (c) {
                case '\\' -> sb.append("\\\\");
                case ';' -> sb.append("\\;");
                case ',' -> sb.append("\\,");
                case '\n' -> sb.append("\\n");
                default -> sb.append(c != '\t' && Character.isISOControl(c) ? ' ' : c);
            }
        }
        return sb.toString();
    }

    /**
     * Splits a line so no part is longer than 75 octets of UTF-8; each continuation starts with a
     * space (which counts). A character is never split, so Hindi text stays valid UTF-8.
     */
    static String fold(String line) {
        StringBuilder sb = new StringBuilder(line.length() + 8);
        int octets = 0;
        int i = 0;
        while (i < line.length()) {
            int cp = line.codePointAt(i);
            int size = new String(Character.toChars(cp)).getBytes(StandardCharsets.UTF_8).length;
            if (octets + size > MAX_OCTETS) {
                sb.append("\r\n ");
                octets = 1;
            }
            sb.appendCodePoint(cp);
            octets += size;
            i += Character.charCount(cp);
        }
        return sb.toString();
    }
}
