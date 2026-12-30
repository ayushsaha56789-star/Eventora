package com.eventora.setting;

import com.eventora.ai.AiDailyLimit;
import com.eventora.config.AiProperties;
import org.springframework.stereotype.Component;

/**
 * The AI assistant's daily limit, from the admin setting {@code ai.dailyLimit}: how many model
 * answers each customer may have per day (India time). It is read at each use, so a change applies
 * at once. A server started with {@code EVENTORA_AI_DAILY_LIMIT=0} keeps the model off whatever the
 * setting says, so whoever runs the server can still switch the model off.
 */
@Component
public class SettingsAiDailyLimit implements AiDailyLimit {

    private final PlatformSettings settings;
    private final AiProperties properties;

    public SettingsAiDailyLimit(PlatformSettings settings, AiProperties properties) {
        this.settings = settings;
        this.properties = properties;
    }

    @Override
    public int perUser() {
        return properties.dailyLimit() == 0 ? 0 : settings.aiDailyLimit();
    }
}
