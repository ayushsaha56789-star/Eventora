package com.eventora.setting;

import com.eventora.admin.ActivityAction;
import com.eventora.admin.ActivityLogService;
import com.eventora.admin.ActivityTarget;
import com.eventora.auth.AuthUser;
import com.eventora.common.exception.ApiException;
import com.eventora.user.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.NoSuchMessageException;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Platform settings: typed values for the code that uses them, and the list admins edit. Values are
 * read from the database each time, so a change applies at once on every server.
 */
@Service
public class PlatformSettings {

    private static final Logger log = LoggerFactory.getLogger(PlatformSettings.class);
    private static final ResourceBundleMessageSource DESCRIPTIONS = new ResourceBundleMessageSource();

    static {
        DESCRIPTIONS.setBasename("i18n/settings");
        DESCRIPTIONS.setDefaultEncoding("UTF-8");
        DESCRIPTIONS.setFallbackToSystemLocale(false);
    }

    private final PlatformSettingRepository settings;
    private final UserRepository users;
    private final ActivityLogService activity;
    private final Clock clock;

    public PlatformSettings(PlatformSettingRepository settings, UserRepository users, ActivityLogService activity,
                            Clock clock) {
        this.settings = settings;
        this.users = users;
        this.activity = activity;
        this.clock = clock;
    }

    public record PlatformSettingDto(String key, String value, SettingType type, String description, Integer min,
                                     Integer max, Integer maxLength, Instant updatedAt, String updatedBy) {}

    public boolean customersCanRegister() {
        return Boolean.parseBoolean(value(PlatformSettingKey.CUSTOMERS_CAN_REGISTER));
    }

    public boolean vendorsCanRegister() {
        return Boolean.parseBoolean(value(PlatformSettingKey.VENDORS_CAN_REGISTER));
    }

    public int maxOpenComplaints() {
        return Integer.parseInt(value(PlatformSettingKey.MAX_OPEN_COMPLAINTS));
    }

    /** The AI assistant's model answers per customer per day; 0 turns the model off. See {@link SettingsAiDailyLimit}. */
    public int aiDailyLimit() {
        return Integer.parseInt(value(PlatformSettingKey.AI_DAILY_LIMIT));
    }

    /** The stored value, or the default when there is no row or the row holds something invalid. */
    @Transactional(readOnly = true)
    public String value(PlatformSettingKey key) {
        return settings.findById(key.key()).map(row -> valid(key, row.getValue())).orElse(key.defaultValue());
    }

    /** Every setting, in the order of {@link PlatformSettingKey}, with descriptions in this language. */
    @Transactional(readOnly = true)
    public List<PlatformSettingDto> list(Locale locale) {
        Map<String, PlatformSetting> rows = settings.findAllByKeyIn(
                        Arrays.stream(PlatformSettingKey.values()).map(PlatformSettingKey::key).toList())
                .stream().collect(Collectors.toMap(PlatformSetting::getKey, Function.identity()));
        return Arrays.stream(PlatformSettingKey.values()).map(key -> {
            PlatformSetting row = rows.get(key.key());
            String value = row == null ? key.defaultValue() : valid(key, row.getValue());
            return new PlatformSettingDto(key.key(), value, key.type(), description(key, locale), key.min(), key.max(),
                    key.maxLength(), row == null ? null : row.getUpdatedAt(),
                    row == null || row.getUpdatedBy() == null ? null : row.getUpdatedBy().getFullName());
        }).toList();
    }

    /**
     * Saves the values that changed and writes one activity-log row naming them. Unknown keys are
     * refused first (SETTING_UNKNOWN), then invalid values (SETTING_INVALID); either way nothing is saved.
     */
    @Transactional
    public List<PlatformSettingDto> update(AuthUser admin, Map<String, String> values, Locale locale) {
        if (values == null || values.isEmpty()) {
            throw ApiException.invalidFields(Map.of("values", "Send at least one setting to change."));
        }
        Map<String, String> unknown = new LinkedHashMap<>();
        values.keySet().stream().filter(k -> PlatformSettingKey.fromKey(k).isEmpty())
                .forEach(k -> unknown.put(k, "There is no setting with this key."));
        if (!unknown.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "SETTING_UNKNOWN", "There is no setting with this key.",
                    unknown);
        }
        Map<PlatformSettingKey, String> wanted = new LinkedHashMap<>();
        Map<String, String> invalid = new LinkedHashMap<>();
        // In the order of the enum, so the log row lists the keys the same way every time.
        for (PlatformSettingKey key : PlatformSettingKey.values()) {
            if (!values.containsKey(key.key())) {
                continue;
            }
            try {
                wanted.put(key, key.normalise(values.get(key.key())));
            } catch (IllegalArgumentException e) {
                invalid.put(key.key(), e.getMessage());
            }
        }
        if (!invalid.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "SETTING_INVALID", "Some settings have invalid values.",
                    invalid);
        }

        Instant now = clock.instant();
        List<String> keys = new ArrayList<>();
        List<String> changes = new ArrayList<>();
        wanted.forEach((key, value) -> {
            PlatformSetting row = settings.findById(key.key()).orElseGet(() -> new PlatformSetting(key.key(),
                    key.defaultValue()));
            String before = valid(key, row.getValue());
            if (before.equals(value) && row.getVersion() != null) {
                return;
            }
            row.change(value, users.getReferenceById(admin.id()), now);
            settings.save(row);
            keys.add(key.key());
            changes.add(key.key() + ": " + before + " → " + value);
        });
        if (!keys.isEmpty()) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("keys", keys);
            details.put("changes", changes);
            activity.record(admin, ActivityAction.SETTINGS_UPDATED, ActivityTarget.SETTING, null,
                    String.join(", ", keys), details);
            settings.flush();
        }
        return list(locale);
    }

    private static String valid(PlatformSettingKey key, String stored) {
        try {
            return key.normalise(stored);
        } catch (IllegalArgumentException e) {
            log.warn("Setting {} holds an invalid value; using the default", key.key());
            return key.defaultValue();
        }
    }

    static String description(PlatformSettingKey key, Locale locale) {
        Locale language = locale != null && "hi".equals(locale.getLanguage()) ? Locale.forLanguageTag("hi") : Locale.ROOT;
        try {
            return DESCRIPTIONS.getMessage(key.key(), null, language);
        } catch (NoSuchMessageException e) {
            return key.key();
        }
    }
}
