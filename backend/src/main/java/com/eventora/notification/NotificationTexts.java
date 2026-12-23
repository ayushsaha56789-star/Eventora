package com.eventora.notification;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.support.ResourceBundleMessageSource;

/**
 * Puts notification texts together in English or Hindi, from {@code i18n/notifications.properties}
 * and {@code i18n/notifications_hi.properties}. Hindi for "hi"; English for any other language.
 *
 * <p>Placeholders are {@code {name}}, filled in one pass: a value that itself contains braces is
 * shown as written. Amounts are written the same way in both languages ("₹12,500", as on the
 * app's pages); dates and payment methods are written in the reader's language.
 */
public final class NotificationTexts {

    public static final Locale HINDI = Locale.forLanguageTag("hi");

    private static final List<Locale> SUPPORTED = List.of(Locale.ENGLISH, HINDI);
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z]+)}");
    private static final DateTimeFormatter DAY_EN = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter DAY_HI = DateTimeFormatter.ofPattern("d MMM yyyy", HINDI);
    private static final ResourceBundleMessageSource MESSAGES = messages();

    /** A notification's title and body, written out. */
    public record Text(String title, String body) {
    }

    private NotificationTexts() {
    }

    /** Hindi for {@code "hi"}; English (the base texts, {@link Locale#ROOT}) for anything else, null included. */
    public static Locale localeOf(String language) {
        return "hi".equals(language) ? HINDI : Locale.ROOT;
    }

    public static Locale localeOf(Locale locale) {
        return localeOf(locale == null ? null : locale.getLanguage());
    }

    /**
     * The language an Accept-Language header asks for: Hindi when it prefers Hindi to English,
     * otherwise English (also when the header is missing or can't be read).
     */
    public static Locale fromAcceptLanguage(String header) {
        if (header == null || header.isBlank()) {
            return Locale.ROOT;
        }
        try {
            return localeOf(Locale.lookup(Locale.LanguageRange.parse(header), SUPPORTED));
        } catch (IllegalArgumentException e) {
            return Locale.ROOT;
        }
    }

    /**
     * The message written out in this language. Empty when the code is unknown, a value can't be
     * read, or the text needs a value that is missing; the caller then shows the stored text.
     */
    public static Optional<Text> render(String key, List<String> args, Locale locale) {
        if (key == null) {
            return Optional.empty();
        }
        Locale language = localeOf(locale);
        Map<String, String> values = new HashMap<>();
        for (String arg : args == null ? List.<String>of() : args) {
            int colon = arg.indexOf(':');
            int equals = arg.indexOf('=', colon + 1);
            if (colon < 1 || equals < 0) {
                return Optional.empty();
            }
            String shown = format(arg.substring(0, colon), arg.substring(equals + 1), language);
            if (shown == null) {
                return Optional.empty();
            }
            values.put(arg.substring(colon + 1, equals), shown);
        }
        String title = fill(text(key + ".title", language), values);
        String body = fill(text(key + ".body", language), values);
        return title == null || body == null ? Optional.empty() : Optional.of(new Text(title, body));
    }

    /**
     * Another text from the same files, such as a line of a notification email, in this language and
     * with its placeholders filled. Empty when the code is unknown or a value it needs is missing.
     */
    public static Optional<String> phrase(String code, Locale locale, Map<String, String> values) {
        return Optional.ofNullable(fill(text(code, localeOf(locale)), values));
    }

    /**
     * "₹12,500", "₹12,50,000" or "₹12,500.50": Indian digit grouping (as on the app's pages), paise
     * only when there are some. Java's own number formats can't group in lakhs, so it is done here.
     */
    public static String rupees(BigDecimal amount) {
        BigDecimal value = amount.setScale(2, RoundingMode.HALF_UP);
        String plain = value.abs().toPlainString();
        int dot = plain.indexOf('.');
        String whole = plain.substring(0, dot);
        StringBuilder grouped = new StringBuilder();
        int head = whole.length() - 3;
        for (int i = 0; i < head; i++) {
            grouped.append(whole.charAt(i));
            if ((head - i - 1) % 2 == 0) {
                grouped.append(',');
            }
        }
        grouped.append(whole.substring(Math.max(head, 0)));
        String paise = value.stripTrailingZeros().scale() > 0 ? plain.substring(dot) : "";
        return (value.signum() < 0 ? "-₹" : "₹") + grouped + paise;
    }

    /** "12 Mar 2027" in English, with the Hindi month name in Hindi. */
    public static String day(LocalDate date, Locale locale) {
        return (localeOf(locale) == HINDI ? DAY_HI : DAY_EN).format(date);
    }

    private static String format(String kind, String value, Locale language) {
        try {
            return switch (kind) {
                case "text" -> value;
                case "money" -> rupees(new BigDecimal(value));
                case "date" -> day(LocalDate.parse(value), language);
                case "method" -> {
                    String name = text("method." + value, language);
                    yield name != null ? name : value.toLowerCase(Locale.ROOT);
                }
                default -> null;
            };
        } catch (NumberFormatException | DateTimeParseException e) {
            return null;
        }
    }

    /** The text with every placeholder filled, or null if it is missing or needs a value it doesn't have. */
    private static String fill(String template, Map<String, String> values) {
        if (template == null) {
            return null;
        }
        Matcher m = PLACEHOLDER.matcher(template);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String value = values.get(m.group(1));
            if (value == null) {
                return null;
            }
            m.appendReplacement(out, Matcher.quoteReplacement(value));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** The raw text (no MessageFormat, so apostrophes stay as written), or null. */
    private static String text(String code, Locale language) {
        return MESSAGES.getMessage(code, null, null, language);
    }

    private static ResourceBundleMessageSource messages() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/notifications");
        source.setDefaultEncoding("UTF-8");
        source.setFallbackToSystemLocale(false);
        return source;
    }
}
