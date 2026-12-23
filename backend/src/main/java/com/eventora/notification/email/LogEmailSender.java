package com.eventora.notification.email;

import lombok.extern.slf4j.Slf4j;

/**
 * {@code eventora.mail.mode=log}: writes each email to the server log instead of sending it, to see
 * what would be sent without a mail server. For local runs only: the log then holds addresses and texts.
 */
@Slf4j
public class LogEmailSender implements EmailSender {

    @Override
    public void send(OutgoingEmail email) {
        log.info("Email not sent (eventora.mail.mode=log)\nTo: {}\nSubject: {}\n\n{}", email.to(), email.subject(),
                email.text());
    }
}
