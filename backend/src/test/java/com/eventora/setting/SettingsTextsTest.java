package com.eventora.setting;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Properties;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** Every setting has a description in English and Hindi, and nothing else is described. */
class SettingsTextsTest {

    @Test
    void englishAndHindiDescribeExactlyTheSettingsThatExist() throws Exception {
        Set<String> keys = Arrays.stream(PlatformSettingKey.values()).map(PlatformSettingKey::key)
                .collect(Collectors.toSet());
        for (String file : new String[] {"i18n/settings.properties", "i18n/settings_hi.properties"}) {
            Properties texts = load(file);
            assertThat(texts.stringPropertyNames()).as(file).isEqualTo(keys);
            texts.stringPropertyNames().forEach(k -> assertThat(texts.getProperty(k)).as(file + " " + k).isNotBlank());
        }
    }

    @Test
    void defaultsAreValidValues() {
        for (PlatformSettingKey key : PlatformSettingKey.values()) {
            assertThat(key.normalise(key.defaultValue())).as(key.key()).isEqualTo(key.defaultValue());
        }
    }

    private static Properties load(String file) throws Exception {
        Properties properties = new Properties();
        try (Reader reader = new InputStreamReader(SettingsTextsTest.class.getClassLoader().getResourceAsStream(file),
                StandardCharsets.UTF_8)) {
            properties.load(reader);
        }
        return properties;
    }
}
