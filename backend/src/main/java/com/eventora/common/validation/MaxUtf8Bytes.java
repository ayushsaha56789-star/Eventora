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
import java.nio.charset.StandardCharsets;

/**
 * The text takes at most {@code value} bytes in UTF-8. For passwords: bcrypt reads only the first
 * 72 bytes and Spring Security refuses longer ones with an error, and a Hindi letter takes 3 bytes,
 * so 72 characters can be more than 72 bytes. Null is valid (use {@code @NotBlank} for that).
 */
@Documented
@Constraint(validatedBy = MaxUtf8Bytes.Validator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT, ElementType.TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface MaxUtf8Bytes {

    int value();

    String message() default "This is too long.";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    final class Validator implements ConstraintValidator<MaxUtf8Bytes, CharSequence> {

        private int max;

        @Override
        public void initialize(MaxUtf8Bytes annotation) {
            max = annotation.value();
        }

        @Override
        public boolean isValid(CharSequence text, ConstraintValidatorContext context) {
            // Each char is at most 3 bytes (a surrogate pair is 4 bytes for 2 chars), so short text needs no encoding.
            return text == null || text.length() * 3 <= max
                    || text.toString().getBytes(StandardCharsets.UTF_8).length <= max;
        }
    }
}
