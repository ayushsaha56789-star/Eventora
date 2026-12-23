package com.eventora.config;

import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import java.io.UnsupportedEncodingException;
import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code eventora.mail.*}: notification emails (see docs/EMAIL.md and notification/email/EmailOutbox).
 * Optional: with {@code mode} off nothing is emailed, and notifications still appear in the app.
 *
 * @param mode   OFF (the default), LOG (write each email to the server log instead of sending it:
 *               for local runs only, as the log then holds addresses and texts) or SMTP
 * @param from   the sender, such as {@code Eventora <bookings@example.com>}; the SMTP user name when blank
 * @param appUrl where the app is, for the links in an email, such as {@code https://eventora.example.com}
 * @param smtp   the mail server, for SMTP
 * @param maxAge a notification still waiting after this long (the mail server was down for days) is
 *               not emailed any more: it would only be news the reader has seen in the app
 * @param poll   how often the job looks for emails to send
 */
@ConfigurationProperties("eventora.mail")
public record EmailProperties(Mode mode, String from, String appUrl, Smtp smtp, Duration maxAge, Duration poll) {

    public enum Mode { OFF, LOG, SMTP }

    /** STARTTLS (usually port 587), SSL (usually 465), or NONE: plain, for a local test server only. */
    public enum Security { STARTTLS, SSL, NONE }

    /** The SMTP server. {@code username} and {@code password} only when it asks to log in. */
    public record Smtp(String host, Integer port, String username, String password, Security security) {

        public Smtp {
            host = blankToNull(host);
            port = port == null ? 587 : port;
            username = blankToNull(username);
            password = blankToNull(password);
            security = security == null ? Security.STARTTLS : security;
            if (port < 1 || port > 65535) {
                throw new IllegalArgumentException("eventora.mail.smtp.port (MAIL_PORT) must be 1 to 65535.");
            }
        }

        /** Never prints the password. */
        @Override
        public String toString() {
            return "Smtp[host=" + host + ", port=" + port + ", username=" + username
                    + ", password=" + (password == null ? "none" : "(hidden)") + ", security=" + security + "]";
        }
    }

    public EmailProperties {
        mode = mode == null ? Mode.OFF : mode;
        from = blankToNull(from);
        appUrl = appUrl(appUrl);
        smtp = smtp == null ? new Smtp(null, null, null, null, null) : smtp;
        maxAge = positive(maxAge, Duration.ofDays(2), "max-age");
        poll = positive(poll, Duration.ofSeconds(30), "poll");
        if (mode == Mode.SMTP) {
            if (smtp.host() == null) {
                throw new IllegalArgumentException(
                        "eventora.mail.mode is smtp, so eventora.mail.smtp.host (MAIL_HOST) must be set.");
            }
            if (from == null && smtp.username() == null) {
                throw new IllegalArgumentException(
                        "eventora.mail.mode is smtp, so eventora.mail.from (MAIL_FROM) or the SMTP user name must be set.");
            }
            sender(from, smtp);
        }
    }

    /** True unless emails are off: notifications are then queued for email. */
    public boolean enabled() {
        return mode != Mode.OFF;
    }

    /** The From address: {@code from}, else the SMTP user name; named "Eventora" unless {@code from} names someone. */
    public InternetAddress sender() {
        return sender(from, smtp);
    }

    private static InternetAddress sender(String from, Smtp smtp) {
        String value = from != null ? from : smtp.username();
        try {
            InternetAddress address = new InternetAddress(value, true);
            if (address.getPersonal() == null) {
                address.setPersonal("Eventora", "UTF-8");
            }
            return address;
        } catch (AddressException | UnsupportedEncodingException e) {
            throw new IllegalArgumentException("eventora.mail.from (MAIL_FROM) is not an email address: " + value);
        }
    }

    private static String appUrl(String value) {
        String url = blankToNull(value) == null ? "http://localhost:4200" : value.strip();
        while (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }
        try {
            URI uri = new URI(url);
            boolean web = "http".equals(uri.getScheme()) || "https".equals(uri.getScheme());
            if (web && uri.getHost() != null && uri.getRawQuery() == null && uri.getRawFragment() == null) {
                return url;
            }
        } catch (URISyntaxException e) {
            // reported below
        }
        throw new IllegalArgumentException(
                "eventora.mail.app-url (EVENTORA_APP_URL) must be an http or https address, such as https://eventora.example.com");
    }

    private static Duration positive(Duration value, Duration fallback, String name) {
        if (value == null) {
            return fallback;
        }
        if (value.isNegative() || value.isZero()) {
            throw new IllegalArgumentException("eventora.mail." + name + " must be longer than zero.");
        }
        return value;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
