package com.eventora.guest;

import java.util.regex.Pattern;

/**
 * Turns a phone number as people type it into digits with the country code, ready for a free
 * {@code https://wa.me/<digits>} link. Indian mobile numbers may be typed without the code.
 */
public final class Phones {

    public static final String INVALID = "Enter a 10-digit mobile number, or the full number with + and the country code.";

    private static final Pattern SEPARATORS = Pattern.compile("[\\s().-]");
    private static final Pattern DIGITS = Pattern.compile("[0-9]+");

    private Phones() {
    }

    /**
     * Blank gives null. {@code 98765 43210}, {@code 098765 43210}, {@code 91 98765 43210} and
     * {@code +91 98765 43210} all give {@code 919876543210}; {@code +44 20 7946 0958} or
     * {@code 0044 20 7946 0958} give {@code 442079460958}.
     *
     * @throws IllegalArgumentException with {@link #INVALID} for anything else
     */
    public static String normalise(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String s = raw.strip();
        boolean plus = s.startsWith("+");
        String digits = SEPARATORS.matcher(plus ? s.substring(1) : s).replaceAll("");
        if (!DIGITS.matcher(digits).matches()) {
            throw new IllegalArgumentException(INVALID);
        }
        if (plus) {
            return international(digits);
        }
        if (digits.startsWith("00")) {
            return international(digits.substring(2));
        }
        if (digits.length() == 10 && indianMobile(digits, 0)) {
            return "91" + digits;
        }
        if (digits.length() == 11 && digits.charAt(0) == '0' && indianMobile(digits, 1)) {
            return "91" + digits.substring(1);
        }
        if (digits.length() == 12 && digits.startsWith("91") && indianMobile(digits, 2)) {
            return digits;
        }
        throw new IllegalArgumentException(INVALID);
    }

    private static String international(String digits) {
        if (digits.length() < 8 || digits.length() > 15 || digits.charAt(0) == '0') {
            throw new IllegalArgumentException(INVALID);
        }
        if (digits.startsWith("91") && !(digits.length() == 12 && indianMobile(digits, 2))) {
            throw new IllegalArgumentException(INVALID);
        }
        return digits;
    }

    /** Indian mobile numbers have 10 digits and start with 6, 7, 8 or 9. */
    private static boolean indianMobile(String digits, int from) {
        char first = digits.charAt(from);
        return first >= '6' && first <= '9';
    }
}
