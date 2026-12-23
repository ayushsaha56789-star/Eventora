package com.eventora.notification.email;

import com.eventora.config.EmailProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** The {@link EmailSender} for {@code eventora.mail.mode}. */
@Configuration(proxyBeanMethods = false)
class EmailConfig {

    @Bean
    EmailSender emailSender(EmailProperties properties) {
        return switch (properties.mode()) {
            case SMTP -> new SmtpEmailSender(properties);
            case LOG -> new LogEmailSender();
            case OFF -> email -> {
                throw new IllegalStateException("Emails are off (eventora.mail.mode=off)");
            };
        };
    }
}
