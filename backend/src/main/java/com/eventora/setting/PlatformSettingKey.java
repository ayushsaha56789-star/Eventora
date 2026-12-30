package com.eventora.setting;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * The platform settings that exist, with their type, default and limits. The database only holds
 * the values (V13); a key with no row there has its default. The descriptions admins see are in
 * {@code i18n/settings.properties}, keyed by {@link #key()}.
 */
public enum PlatformSettingKey {

    /** New customers can create an account. Existing customers can always sign in. */
    CUSTOMERS_CAN_REGISTER("registration.customersOpen", SettingType.BOOLEAN, "true", null, null, null),
    /** New vendors can sign up. Existing vendors aren't affected. */
    VENDORS_CAN_REGISTER("registration.vendorsOpen", SettingType.BOOLEAN, "true", null, null, null),
    /** How many complaints one account can have open (OPEN or IN_REVIEW) at once. */
    MAX_OPEN_COMPLAINTS("complaints.maxOpen", SettingType.NUMBER, "5", 1, 20, null),
    /**
     * The AI assistant's model answers per customer per day (India time); 0 turns the model off and
     * the quick tools still answer. Read through {@link SettingsAiDailyLimit}.
     */
    AI_DAILY_LIMIT("ai.dailyLimit", SettingType.NUMBER, "20", 0, 200, null);

    private static final Pattern WHOLE_NUMBER = Pattern.compile("-?\\d{1,9}");

    private final String key;
    private final SettingType type;
    private final String defaultValue;
    private final Integer min;
    private final Integer max;
    private final Integer maxLength;

    PlatformSettingKey(String key, SettingType type, String defaultValue, Integer min, Integer max, Integer maxLength) {
        this.key = key;
        this.type = type;
        this.defaultValue = defaultValue;
        this.min = min;
        this.max = max;
        this.maxLength = maxLength;
    }

    public String key() {
        return key;
    }

    public SettingType type() {
        return type;
    }

    public String defaultValue() {
        return defaultValue;
    }

    public Integer min() {
        return min;
    }

    public Integer max() {
        return max;
    }

    public Integer maxLength() {
        return maxLength;
    }

    public static Optional<PlatformSettingKey> fromKey(String key) {
        return Arrays.stream(values()).filter(k -> k.key.equals(key)).findFirst();
    }

    /**
     * The value as it is stored: {@code true}/{@code false}, a plain whole number, or trimmed text.
     *
     * @throws IllegalArgumentException with an English message saying what is allowed
     */
    public String normalise(String raw) {
        String value = raw == null ? "" : raw.trim();
        return switch (type) {
            case BOOLEAN -> {
                String lower = value.toLowerCase(Locale.ROOT);
                if (!lower.equals("true") && !lower.equals("false")) {
                    throw new IllegalArgumentException("Must be true or false.");
                }
                yield lower;
            }
            case NUMBER -> {
                String range = "Must be a whole number from " + min + " to " + max + ".";
                if (!WHOLE_NUMBER.matcher(value).matches()) {
                    throw new IllegalArgumentException(range);
                }
                int number = Integer.parseInt(value);
                if (number < min || number > max) {
                    throw new IllegalArgumentException(range);
                }
                yield Integer.toString(number);
            }
            case TEXT -> {
                if (value.length() > maxLength) {
                    throw new IllegalArgumentException("Must be at most " + maxLength + " characters.");
                }
                yield value;
            }
        };
    }
}
