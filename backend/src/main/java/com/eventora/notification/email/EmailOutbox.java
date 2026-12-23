package com.eventora.notification.email;

import com.eventora.config.EmailProperties;
import com.eventora.notification.EmailState;
import com.eventora.notification.Notification;
import com.eventora.notification.NotificationTexts;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Limit;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Emails the notifications that are waiting (see V10__email_notifications.sql). A notification is
 * queued in the same transaction as the change it describes; this job sends it afterwards, outside
 * any transaction, so a slow mail server never holds up a booking.
 *
 * <ul>
 *   <li>Written in the reader's preferred language (their account setting), with a link to the
 *       page it is about and one to turn the emails off.</li>
 *   <li>Not sent to demo accounts (their addresses aren't real), suspended accounts, users who
 *       turned emails off, or for a notification already read in the app or older than
 *       {@code eventora.mail.max-age}.</li>
 *   <li>Tried {@value #MAX_ATTEMPTS} times, 5 and then 10 minutes apart, before it is given up.</li>
 *   <li>At most {@value #BATCH} emails per run, so one run stays short. There is no daily cap: a
 *       mail server that refuses for being over its own limit counts as a failed try.</li>
 *   <li>Sent once only, also with more than one backend: each email is claimed before it is sent.
 *       A claim lasts {@code LEASE}, long enough for a whole run against a slow server; after that,
 *       an email whose run stopped half-way is tried again.</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailOutbox {

    static final int BATCH = 20;
    static final int MAX_ATTEMPTS = 3;
    static final Duration LEASE = Duration.ofMinutes(30);
    static final Duration RETRY_STEP = Duration.ofMinutes(5);

    private final NotificationEmailRepository queue;
    private final UserRepository users;
    private final EmailProperties properties;
    private final EmailSender sender;
    private final Clock clock;

    /** How one run went. */
    public record Run(int sent, int skipped, int failed) {
        Run plus(EmailState state) {
            return switch (state) {
                case SENT -> new Run(sent + 1, skipped, failed);
                case SKIPPED -> new Run(sent, skipped + 1, failed);
                case FAILED, PENDING -> new Run(sent, skipped, failed + 1);
            };
        }

        public int total() {
            return sent + skipped + failed;
        }
    }

    @Scheduled(initialDelayString = "${eventora.mail.poll:PT30S}", fixedDelayString = "${eventora.mail.poll:PT30S}")
    public void sendWaiting() {
        if (properties.enabled()) {
            Run run = sendDue(sender, clock.instant());
            if (run.failed() > 0) {
                log.warn("Notification emails: {} sent, {} not sent this time", run.sent(), run.failed());
            }
        }
    }

    /** Sends up to {@value #BATCH} that are due at {@code now} through {@code sender}. */
    public Run sendDue(EmailSender sender, Instant now) {
        Run run = new Run(0, 0, 0);
        for (Long id : queue.findDue(now, Limit.of(BATCH))) {
            if (queue.claim(id, now, now.plus(LEASE)) == 1) {
                EmailState result = sendOne(id, sender, now);
                if (result != null) {
                    run = run.plus(result);
                }
            }
        }
        return run;
    }

    private EmailState sendOne(Long id, EmailSender sender, Instant now) {
        Notification n = queue.findById(id).orElse(null);
        if (n == null) {
            return null;
        }
        User user = users.findById(n.getUserId()).orElse(null);
        String skip = reasonToSkip(n, user, now);
        if (skip != null) {
            queue.finish(id, EmailState.SKIPPED, null, null);
            log.debug("Notification {} not emailed: {}", id, skip);
            return EmailState.SKIPPED;
        }
        int attempt = n.getEmailAttempts();
        if (attempt > MAX_ATTEMPTS) {
            // A run stopped while sending it, more than once.
            queue.finish(id, EmailState.FAILED, null, null);
            return EmailState.FAILED;
        }
        try {
            sender.send(compose(n, user));
        } catch (RuntimeException e) {
            boolean last = attempt >= MAX_ATTEMPTS;
            queue.finish(id, last ? EmailState.FAILED : EmailState.PENDING,
                    last ? null : now.plus(RETRY_STEP.multipliedBy(attempt)), null);
            log.warn("Notification {} could not be emailed (try {} of {}): {}", id, attempt, MAX_ATTEMPTS,
                    e.getMessage());
            return last ? EmailState.FAILED : EmailState.PENDING;
        }
        queue.finish(id, EmailState.SENT, null, now);
        log.debug("Notification {} emailed", id);
        return EmailState.SENT;
    }

    private String reasonToSkip(Notification n, User user, Instant now) {
        if (user == null) {
            return "the account is gone";
        }
        if (user.isDemo()) {
            return "a demo account";
        }
        if (user.isSuspended()) {
            return "the account is suspended";
        }
        if (!user.isEmailNotifications()) {
            return "the user turned emails off";
        }
        if (n.getReadAt() != null) {
            return "already read in the app";
        }
        if (n.getCreatedAt().plus(properties.maxAge()).isBefore(now)) {
            return "too old";
        }
        return null;
    }

    /** The email for this notification, in the reader's language. */
    OutgoingEmail compose(Notification n, User user) {
        Locale language = NotificationTexts.localeOf(user.getPreferredLanguage());
        NotificationTexts.Text text = NotificationTexts.render(n.getMessageKey(), n.getMessageArgs(), language)
                .orElseGet(() -> new NotificationTexts.Text(n.getTitle(), n.getBody()));
        StringBuilder body = new StringBuilder();
        if (text.body() != null && !text.body().isBlank()) {
            body.append(text.body()).append("\n\n");
        }
        if (isAppRoute(n.getLink())) {
            body.append(line("email.open", language, properties.appUrl() + n.getLink())).append("\n\n");
        }
        // "-- " starts a signature, which mail apps show quieter.
        body.append("-- \n").append(line("email.why", language, properties.appUrl() + "/account")).append('\n');
        return new OutgoingEmail(user.getEmail(), text.title(), body.toString());
    }

    private static String line(String code, Locale language, String url) {
        return NotificationTexts.phrase(code, language, Map.of("url", url))
                .orElseThrow(() -> new IllegalStateException("Email text " + code + " is missing"));
    }

    /** "/app/bookings/12": a path in the app, so the link can only lead there. */
    private static boolean isAppRoute(String link) {
        return link != null && link.matches("/(?![/\\\\])[A-Za-z0-9/_\\-.?=&%]*");
    }
}
