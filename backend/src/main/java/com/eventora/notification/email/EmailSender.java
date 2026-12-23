package com.eventora.notification.email;

/** Sends one email: {@link SmtpEmailSender}, or {@link LogEmailSender} for local runs. */
public interface EmailSender {

    /**
     * Sends it now.
     *
     * @throws RuntimeException if it could not be sent (the outbox tries again later)
     */
    void send(OutgoingEmail email);
}
