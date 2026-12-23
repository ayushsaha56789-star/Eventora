package com.eventora.notification.email;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.notification.NotificationService;
import com.eventora.notification.NotificationType;
import com.jayway.jsonpath.JsonPath;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.MailSendException;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Notifications by email: queued with the change they describe, sent afterwards by the outbox job in
 * the reader's language, and not sent where they shouldn't be. The test profile queues them (mode
 * log) but never runs the job on its own, so each test runs it with a stand-in sender.
 */
class EmailNotificationIntegrationTest extends BookingTestSupport {

    @Autowired
    EmailOutbox outbox;

    @Autowired
    NotificationService notifications;

    @Autowired
    DataSource dataSource;

    JdbcTemplate jdbc;

    final List<OutgoingEmail> sent = new ArrayList<>();

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
    }

    @Test
    void bookingNewsIsEmailedInTheReadersLanguage() throws Exception {
        String email = uniqueEmail("mail");
        String customer = bearer(registerCustomer(email));
        patchMe(customer, "{\"preferredLanguage\":\"hi\"}").andExpect(status().isOk());
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD,
                packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00");
        String ref = JsonPath.read(getAs("/api/bookings/" + id, customer).andReturn().getResponse()
                .getContentAsString(), "$.data.booking.bookingRef");
        postEmpty("/api/bookings/" + id + "/accept", vendor(MARIGOLD_LOGIN)).andExpect(status().isOk());

        // Queued with the booking change, not sent yet.
        assertThat(states(email)).containsExactly("PENDING");

        sendAllDue(sent::add, Instant.now().plusSeconds(1));

        List<OutgoingEmail> mine = to(email);
        assertThat(mine).hasSize(1);
        OutgoingEmail accepted = mine.getFirst();
        assertThat(accepted.subject()).isEqualTo("बुकिंग " + ref + " स्वीकार हुई");
        assertThat(accepted.text()).isEqualTo("""
                Marigold Moments Decor ने आपका अनुरोध ₹8,500 में स्वीकार कर लिया है। अब वे इसे पक्का करेंगे।

                Eventora में खोलें: http://localhost:4200/app/bookings/%d

                --\s
                आपको यह ईमेल इसलिए मिला है क्योंकि आपके Eventora खाते में ईमेल सूचनाएँ चालू हैं। इन्हें बंद करने के लिए \
                अपने खाते के पेज पर "मेरी सूचनाएँ ईमेल पर भेजें" से सही का निशान हटाएँ: http://localhost:4200/account
                """.formatted(id));
        assertThat(states(email)).containsExactly("SENT");
        assertThat(jdbc.queryForObject("""
                select count(*) from notifications n join users u on u.id = n.user_id
                where u.email = ? and n.emailed_at is not null and n.email_attempts = 1
                """, Integer.class, email)).isEqualTo(1);

        // The demo vendor's "new request" is not emailed: demo addresses aren't real.
        assertThat(jdbc.queryForList("""
                select n.email_state from notifications n join users u on u.id = n.user_id
                where u.email = ? and n.booking_id = ?
                """, String.class, MARIGOLD_LOGIN, id)).containsExactly("SKIPPED");

        // Sent once only.
        sent.clear();
        sendAllDue(sent::add, Instant.now().plusSeconds(2));
        assertThat(to(email)).isEmpty();
    }

    @Test
    void notSentToThoseWhoTurnedEmailsOffOrHaveSeenItAlready() throws Exception {
        String off = uniqueEmail("mail-off");
        String offAuth = bearer(registerCustomer(off));
        patchMe(offAuth, "{\"emailNotifications\":false}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.emailNotifications").value(false));
        notify(off, "Title", "Body", "/app/bookings");

        String seen = uniqueEmail("mail-seen");
        registerCustomer(seen);
        long seenId = notify(seen, "Title", "Body", "/app/bookings");
        notifications.markRead(userId(seen), seenId, Locale.ROOT);

        String late = uniqueEmail("mail-late");
        registerCustomer(late);
        notify(late, "Title", "Body", "/app/bookings");

        sendAllDue(sent::add, Instant.now().plusSeconds(1).plus(Duration.ofDays(3)));

        assertThat(to(off)).isEmpty();
        assertThat(to(seen)).isEmpty();
        assertThat(to(late)).isEmpty();
        assertThat(states(off)).containsExactly("SKIPPED");
        assertThat(states(seen)).containsExactly("SKIPPED");
        assertThat(states(late)).containsExactly("SKIPPED");
    }

    @Test
    void aFailedEmailIsTriedAgainAndGivenUpAfterThreeTries() throws Exception {
        String refused = uniqueEmail("mail-refused");
        registerCustomer(refused);
        notify(refused, "Title", "Body", "/app/bookings");
        String flaky = uniqueEmail("mail-flaky");
        registerCustomer(flaky);
        // Written before notifications had codes: sent as stored. A link out of the app is left out.
        notify(flaky, "Booking update", "Your booking changed.", "https://elsewhere.example/phish");

        AtomicInteger flakyTries = new AtomicInteger();
        EmailSender sender = email -> {
            if (email.to().equals(refused) || (email.to().equals(flaky) && flakyTries.incrementAndGet() == 1)) {
                throw new MailSendException("550 Mailbox unavailable");
            }
            sent.add(email);
        };
        Instant start = Instant.now().plusSeconds(1);

        sendAllDue(sender, start);
        assertThat(attempts(refused)).isEqualTo(1);
        assertThat(states(refused)).containsExactly("PENDING");
        assertThat(states(flaky)).containsExactly("PENDING");

        // Not due again until 5 minutes later, then 10 minutes after that.
        sendAllDue(sender, start.plus(Duration.ofMinutes(4)));
        assertThat(attempts(refused)).isEqualTo(1);
        sendAllDue(sender, start.plus(Duration.ofMinutes(5)));
        assertThat(attempts(refused)).isEqualTo(2);
        assertThat(states(flaky)).containsExactly("SENT");
        sendAllDue(sender, start.plus(Duration.ofMinutes(14)));
        assertThat(attempts(refused)).isEqualTo(2);
        sendAllDue(sender, start.plus(Duration.ofMinutes(15)));
        assertThat(attempts(refused)).isEqualTo(3);
        assertThat(states(refused)).containsExactly("FAILED");
        sendAllDue(sender, start.plus(Duration.ofHours(1)));
        assertThat(attempts(refused)).isEqualTo(3);

        assertThat(to(refused)).isEmpty();
        assertThat(to(flaky)).singleElement().satisfies(email -> {
            assertThat(email.subject()).isEqualTo("Booking update");
            assertThat(email.text()).startsWith("Your booking changed.\n\n-- \nYou get this email because ")
                    .contains("http://localhost:4200/account").doesNotContain("elsewhere");
        });
    }

    @Test
    void theAccountPageShowsAndChangesTheChoice() throws Exception {
        String auth = bearer(registerCustomer(uniqueEmail("mail-me")));
        getAs("/api/users/me", auth).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.emailNotifications").value(true))
                // The test profile writes emails to the log; only a mail server counts as sending them.
                .andExpect(jsonPath("$.data.emailAvailable").value(false));

        patchMe(auth, "{\"emailNotifications\":false}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.emailNotifications").value(false));
        // Other changes leave it as it is.
        patchMe(auth, "{\"fullName\":\"Asha Rao\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.emailNotifications").value(false));
        patchMe(auth, "{\"emailNotifications\":true}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.emailNotifications").value(true));
    }

    /**
     * Runs the job until nothing is due at {@code now}. Other test classes leave notifications waiting
     * too: they are sent through the same sender, and each test looks only at its own addresses.
     */
    private void sendAllDue(EmailSender sender, Instant now) {
        for (int run = 0; run < 100 && outbox.sendDue(sender, now).total() > 0; run++) {
            // next batch
        }
        assertThat(outbox.sendDue(sender, now).total()).isZero();
    }

    private long notify(String email, String title, String body, String link) {
        notifications.send(userId(email), NotificationType.BOOKING_CONFIRMED, title, body, link, null);
        return jdbc.queryForObject("select max(id) from notifications where user_id = ?", Long.class, userId(email));
    }

    private long userId(String email) {
        return jdbc.queryForObject("select id from users where email = ?", Long.class, email);
    }

    private List<String> states(String email) {
        return jdbc.queryForList("""
                select n.email_state from notifications n join users u on u.id = n.user_id
                where u.email = ? order by n.id
                """, String.class, email);
    }

    private int attempts(String email) {
        return jdbc.queryForObject("""
                select n.email_attempts from notifications n join users u on u.id = n.user_id where u.email = ?
                """, Integer.class, email);
    }

    private List<OutgoingEmail> to(String email) {
        return sent.stream().filter(e -> e.to().equals(email)).toList();
    }

    private ResultActions patchMe(String auth, String json) throws Exception {
        return mvc.perform(patch("/api/users/me").header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
