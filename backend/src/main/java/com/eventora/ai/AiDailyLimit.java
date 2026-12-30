package com.eventora.ai;

/**
 * How many model answers each customer may have per day (India time); 0 turns the model off. By
 * default it is {@code eventora.ai.daily-limit}. A bean of this type (for example one that reads a
 * platform setting) takes its place.
 */
@FunctionalInterface
public interface AiDailyLimit {

    int perUser();
}
