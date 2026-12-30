package com.eventora.setting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.eventora.config.AiProperties;
import org.junit.jupiter.api.Test;

/** The admin setting decides the AI assistant's daily limit, unless the server switched the model off. */
class SettingsAiDailyLimitTest {

    @Test
    void theSettingDecidesTheLimit() {
        PlatformSettings settings = mock(PlatformSettings.class);
        when(settings.aiDailyLimit()).thenReturn(7);

        assertThat(new SettingsAiDailyLimit(settings, properties(20)).perUser()).isEqualTo(7);
        assertThat(new SettingsAiDailyLimit(settings, properties(null)).perUser()).isEqualTo(7);
    }

    @Test
    void aServerStartedWithZeroKeepsTheModelOff() {
        PlatformSettings settings = mock(PlatformSettings.class);

        assertThat(new SettingsAiDailyLimit(settings, properties(0)).perUser()).isZero();
        verifyNoInteractions(settings);
    }

    private static AiProperties properties(Integer dailyLimit) {
        return new AiProperties(null, null, null, null, dailyLimit, null, null, null);
    }
}
