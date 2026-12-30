package com.eventora.ai;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.springframework.context.support.ResourceBundleMessageSource;

/**
 * The assistant's own words, in English or Hindi (i18n/assistant*.properties): the quick tools'
 * names, the answers' first lines, and every built-in answer used without the model.
 */
final class AiTexts {

    private static final ResourceBundleMessageSource TEXT = new ResourceBundleMessageSource();
    private static final Locale HINDI = Locale.forLanguageTag("hi");

    static {
        TEXT.setBasename("i18n/assistant");
        TEXT.setDefaultEncoding("UTF-8");
        TEXT.setFallbackToSystemLocale(false);
    }

    private AiTexts() {
    }

    /** "hi" or "en"; anything else is English. */
    static String language(String language) {
        return "hi".equals(language) ? "hi" : "en";
    }

    static String get(String language, String key, Object... args) {
        return TEXT.getMessage(key, args.length == 0 ? null : args, locale(language));
    }

    /** A list kept as one text, its items separated by |. */
    static List<String> list(String language, String key) {
        return Arrays.stream(get(language, key).split("\\|")).map(String::strip).filter(s -> !s.isEmpty()).toList();
    }

    static String label(String language, AiAction action) {
        return get(language, "action." + action.path());
    }

    private static Locale locale(String language) {
        return "hi".equals(language) ? HINDI : Locale.ROOT;
    }
}
