package com.eventora.notification;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * What a notification says: a message code (a key in {@code i18n/notifications.properties}) and its
 * values. The sentence is put together when someone reads the notification, in their language
 * (see {@link NotificationTexts}).
 *
 * <p>Values keep their kind, so each language can write them its own way: {@link #text} as written
 * (names, booking references, people's own words), {@link #money} as rupees, {@link #date} as a
 * day and {@link #method} as the name of a payment method. They are stored as
 * {@code "kind:name=value"}, for example {@code "money:amount=12500.00"}.
 */
public final class NotificationMessage {

    /** Longest value kept. The body is cut to 500 characters in the end anyway. */
    static final int MAX_VALUE = 500;

    private static final Pattern NAME = Pattern.compile("[A-Za-z]+");

    private final String key;
    private final List<String> args = new ArrayList<>();

    private NotificationMessage(String key) {
        this.key = Objects.requireNonNull(key, "key");
    }

    public static NotificationMessage of(String key) {
        return new NotificationMessage(key);
    }

    /** A value shown as written. */
    public NotificationMessage text(String name, String value) {
        return add("text", name, value);
    }

    /** An amount in rupees, shown as "₹12,500". */
    public NotificationMessage money(String name, BigDecimal amount) {
        return add("money", name, amount == null ? null : amount.toPlainString());
    }

    /** A day, shown as "12 Mar 2027" (in Hindi with the Hindi month name). */
    public NotificationMessage date(String name, LocalDate day) {
        return add("date", name, day == null ? null : day.toString());
    }

    /** A payment method, shown with its name from the {@code method.*} texts. */
    public NotificationMessage method(String name, Enum<?> method) {
        return add("method", name, method == null ? null : method.name());
    }

    public String key() {
        return key;
    }

    /** The values in their stored form. */
    public List<String> args() {
        return List.copyOf(args);
    }

    /**
     * A missing value is left out: its placeholder can't be filled, which {@link NotificationService}
     * reports when sending, so the mistake shows up in tests.
     */
    private NotificationMessage add(String kind, String name, String value) {
        if (!NAME.matcher(name).matches()) {
            throw new IllegalArgumentException("A value name has letters only: " + name);
        }
        if (value != null) {
            String kept = value.length() <= MAX_VALUE ? value : value.substring(0, MAX_VALUE - 1) + "…";
            args.add(kind + ":" + name + "=" + kept);
        }
        return this;
    }
}
