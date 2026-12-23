package com.eventora.notification.email;

import com.eventora.config.EmailProperties;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.springframework.mail.MailPreparationException;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;

/**
 * {@code eventora.mail.mode=smtp}: sends through any SMTP server, such as a free mail account's
 * (see docs/EMAIL.md). Plain text in UTF-8, marked as sent automatically so out-of-office replies
 * stay away. Gives up on a slow server after 10 seconds; the outbox tries again later.
 */
public class SmtpEmailSender implements EmailSender {

    static final String TIMEOUT_MS = "10000";

    private final JavaMailSenderImpl mail = new JavaMailSenderImpl();
    private final InternetAddress from;

    public SmtpEmailSender(EmailProperties properties) {
        EmailProperties.Smtp smtp = properties.smtp();
        from = properties.sender();
        mail.setHost(smtp.host());
        mail.setPort(smtp.port());
        mail.setDefaultEncoding(StandardCharsets.UTF_8.name());
        Properties settings = mail.getJavaMailProperties();
        settings.setProperty("mail.smtp.connectiontimeout", TIMEOUT_MS);
        settings.setProperty("mail.smtp.timeout", TIMEOUT_MS);
        settings.setProperty("mail.smtp.writetimeout", TIMEOUT_MS);
        if (smtp.username() != null) {
            mail.setUsername(smtp.username());
            mail.setPassword(smtp.password());
            settings.setProperty("mail.smtp.auth", "true");
        }
        switch (smtp.security()) {
            case STARTTLS -> {
                settings.setProperty("mail.smtp.starttls.enable", "true");
                settings.setProperty("mail.smtp.starttls.required", "true");
                settings.setProperty("mail.smtp.ssl.checkserveridentity", "true");
            }
            case SSL -> {
                settings.setProperty("mail.smtp.ssl.enable", "true");
                settings.setProperty("mail.smtp.ssl.checkserveridentity", "true");
            }
            case NONE -> {
                // Plain: only for a test server on this machine, such as Mailpit.
            }
        }
    }

    @Override
    public void send(OutgoingEmail email) {
        MimeMessage message = mail.createMimeMessage();
        try {
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setFrom(from);
            helper.setTo(email.to());
            helper.setSubject(email.subject());
            helper.setText(email.text(), false);
            message.setHeader("Auto-Submitted", "auto-generated");
            message.setHeader("X-Auto-Response-Suppress", "All");
        } catch (MessagingException e) {
            throw new MailPreparationException("The email could not be put together", e);
        }
        mail.send(message);
    }
}
