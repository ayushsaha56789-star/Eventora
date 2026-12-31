package com.eventora.common.validation;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Text someone writes for another person to read (a message, a note, a review). It may not hold
 * control characters, apart from tab and, where {@link #lines} allows them, line breaks. It may not
 * hold invisible characters that change how the text around them reads either:
 * <ul>
 *   <li>bidi embeddings, overrides and isolates (U+202A to U+202E, U+2066 to U+2069), which can
 *       make a reference or an amount read backwards;</li>
 *   <li>the zero-width space (U+200B), the word joiner and invisible operators (U+2060 to U+2064)
 *       and the byte order mark (U+FEFF);</li>
 *   <li>half of a surrogate pair.</li>
 * </ul>
 * The zero-width joiner and non-joiner (Hindi conjuncts, emoji) and the left-to-right and
 * right-to-left marks are allowed. Null is valid (use {@code @NotBlank} for that).
 */
@Documented
@Constraint(validatedBy = PlainText.Validator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT, ElementType.TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface PlainText {

    String MESSAGE = "Remove the control or hidden formatting characters from this text.";

    /**
     * Whether line breaks (CR, LF and the line and paragraph separators U+2028, U+2029) are
     * allowed: false for a one-line field, such as a reference or a name.
     */
    boolean lines() default true;

    String message() default MESSAGE;

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    final class Validator implements ConstraintValidator<PlainText, CharSequence> {

        private boolean lines;

        @Override
        public void initialize(PlainText annotation) {
            lines = annotation.lines();
        }

        @Override
        public boolean isValid(CharSequence text, ConstraintValidatorContext context) {
            return isPlain(text, lines);
        }

        /** The same check, for text a service validates itself. */
        public static boolean isPlain(CharSequence text, boolean lines) {
            if (text == null) {
                return true;
            }
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                if (Character.isHighSurrogate(c)) {
                    if (i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                        i++;
                        continue;
                    }
                    return false;
                }
                if (Character.isLowSurrogate(c) || !allowed(c, lines)) {
                    return false;
                }
            }
            return true;
        }

        private static boolean allowed(char c, boolean lines) {
            if (c == '\n' || c == '\r' || c == 0x2028 || c == 0x2029) {
                return lines;
            }
            if (c == '\t') {
                return true;
            }
            if (c < 0x20 || (c >= 0x7F && c <= 0x9F)) {
                return false;
            }
            boolean bidiControl = (c >= 0x202A && c <= 0x202E) || (c >= 0x2066 && c <= 0x2069);
            boolean invisible = c == 0x200B || (c >= 0x2060 && c <= 0x2064) || c == 0xFEFF;
            return !bidiControl && !invisible;
        }
    }
}
