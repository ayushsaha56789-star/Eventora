package com.eventora.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.calendar.IcsWriter.Details;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

/** The iCalendar text: structure, escaping, folding and times. */
class IcsWriterTest {

    private static final Instant STAMP = Instant.parse("2027-01-10T06:30:00Z");

    @Test
    void aCalendarHasItsHeaderAndEntries() {
        String ics = new IcsWriter("Asha's party", STAMP)
                .timed("event-7@eventora", Instant.parse("2027-02-01T11:30:00Z"), Instant.parse("2027-02-01T17:30:00Z"),
                        new Details("Asha's party", "Cake at 8", "Pune", false))
                .allDay("task-3@eventora", LocalDate.of(2027, 1, 20), LocalDate.of(2027, 1, 20),
                        new Details("To do: Order the cake", null, null, true))
                .finish();

        assertThat(ics).isEqualTo(String.join("\r\n",
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Eventora//Event planner//EN",
                "CALSCALE:GREGORIAN",
                "METHOD:PUBLISH",
                "X-WR-CALNAME:Asha's party",
                "BEGIN:VEVENT",
                "UID:event-7@eventora",
                "DTSTAMP:20270110T063000Z",
                "DTSTART:20270201T113000Z",
                "DTEND:20270201T173000Z",
                "SUMMARY:Asha's party",
                "DESCRIPTION:Cake at 8",
                "LOCATION:Pune",
                "TRANSP:OPAQUE",
                "END:VEVENT",
                "BEGIN:VEVENT",
                "UID:task-3@eventora",
                "DTSTAMP:20270110T063000Z",
                "DTSTART;VALUE=DATE:20270120",
                "DTEND;VALUE=DATE:20270121",
                "SUMMARY:To do: Order the cake",
                "TRANSP:TRANSPARENT",
                "END:VEVENT",
                "END:VCALENDAR",
                ""));
    }

    @Test
    void finishingTwiceGivesTheSameFile() {
        IcsWriter writer = new IcsWriter("Empty", STAMP);
        String first = writer.finish();
        assertThat(writer.finish()).isEqualTo(first);
        assertThat(first).endsWith("X-WR-CALNAME:Empty\r\nEND:VCALENDAR\r\n");
        assertThatThrownBy(() -> writer.allDay("x", LocalDate.of(2027, 1, 1), LocalDate.of(2027, 1, 1),
                new Details("X", null, null, false))).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void textIsEscaped() {
        assertThat(IcsWriter.escape("Lunch, dinner; and \\ more\r\nNext line\rThird\nFourth"))
                .isEqualTo("Lunch\\, dinner\\; and \\\\ more\\nNext line\\nThird\\nFourth");
        assertThat(IcsWriter.escape("Tab\tkept, bell\u0007 gone")).isEqualTo("Tab\tkept\\, bell  gone");
    }

    @Test
    void longLinesAreFoldedAt75Octets() {
        String line = "DESCRIPTION:" + "a".repeat(200);
        String folded = IcsWriter.fold(line);

        String[] parts = folded.split("\r\n");
        assertThat(parts).hasSize(3);
        assertThat(parts[0]).hasSize(75);
        assertThat(parts[1]).startsWith(" ").hasSize(75);
        assertThat(String.join("", Arrays.stream(parts).map(p -> p.startsWith(" ") ? p.substring(1) : p).toList()))
                .isEqualTo(line);
        assertThat(IcsWriter.fold("SUMMARY:short")).isEqualTo("SUMMARY:short");
    }

    @Test
    void foldingNeverSplitsACharacter() {
        String line = "SUMMARY:" + "बजट का बँटवारा तय करें ".repeat(6) + "🎉";
        String folded = IcsWriter.fold(line);

        for (String part : folded.split("\r\n")) {
            assertThat(part.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75);
            assertThat(new String(part.getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8)).isEqualTo(part);
            assertThat(Character.isLowSurrogate(part.charAt(part.startsWith(" ") ? 1 : 0))).isFalse();
        }
        assertThat(folded.replace("\r\n ", "")).isEqualTo(line);
    }

    @Test
    void emptyTextIsLeftOutAndBadTimesAreRefused() {
        String ics = new IcsWriter("X", STAMP).allDay("e@x", LocalDate.of(2027, 3, 1), LocalDate.of(2027, 3, 2),
                new Details("Fair", "  ", null, false)).finish();
        assertThat(ics).contains("DTEND;VALUE=DATE:20270303").doesNotContain("DESCRIPTION").doesNotContain("LOCATION");

        IcsWriter writer = new IcsWriter("X", STAMP);
        Instant t = Instant.parse("2027-02-01T11:30:00Z");
        assertThatThrownBy(() -> writer.timed("e@x", t, t, new Details("X", null, null, false)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> writer.allDay("e@x", LocalDate.of(2027, 3, 2), LocalDate.of(2027, 3, 1),
                new Details("X", null, null, false))).isInstanceOf(IllegalArgumentException.class);
    }
}
