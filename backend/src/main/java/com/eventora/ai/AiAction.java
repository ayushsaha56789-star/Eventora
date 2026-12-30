package com.eventora.ai;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Arrays;
import java.util.Optional;

/** The assistant's quick tools. Each one works on one event and has a built-in answer for when the model is off. */
public enum AiAction {
    PLAN_EVENT("plan-event"),
    CREATE_BUDGET("create-budget"),
    FIND_VENDORS("find-vendors"),
    SUGGEST_THEMES("suggest-themes"),
    CREATE_CHECKLIST("create-checklist"),
    EXPLAIN_BUDGET("explain-budget");

    private final String path;

    AiAction(String path) {
        this.path = path;
    }

    /** The name in the API: {@code /api/ai/actions/plan-event} and {@code "action": "plan-event"}. */
    @JsonValue
    public String path() {
        return path;
    }

    public static Optional<AiAction> fromPath(String path) {
        return Arrays.stream(values()).filter(a -> a.path.equals(path)).findFirst();
    }
}
