package com.eventora.ai;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What is sent to the model: the rules and event facts ({@code system}), the conversation so far
 * and the question ({@code turns}, the last one the customer's), and the JSON schema the answer
 * must follow.
 */
public record AiPrompt(String system, List<Turn> turns, Map<String, Object> schema) {

    public AiPrompt {
        turns = List.copyOf(turns);
        // Kept in order: the model tends to write the properties in the order the schema lists them.
        schema = Collections.unmodifiableMap(new LinkedHashMap<>(schema));
    }

    /** {@code fromCustomer} false: an earlier answer of the assistant. */
    public record Turn(boolean fromCustomer, String text) {
    }
}
