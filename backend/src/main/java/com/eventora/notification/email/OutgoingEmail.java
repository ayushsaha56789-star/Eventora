package com.eventora.notification.email;

/**
 * One plain-text email. The subject is kept to one line: line breaks and other control characters
 * become spaces, so a value written by a user can't add mail headers.
 */
public record OutgoingEmail(String to, String subject, String text) {

    static final int MAX_SUBJECT = 150;

    public OutgoingEmail {
        subject = subject == null ? "" : subject.replaceAll("\\p{Cntrl}+", " ").strip();
        if (subject.length() > MAX_SUBJECT) {
            subject = subject.substring(0, MAX_SUBJECT - 1) + "…";
        }
    }
}
