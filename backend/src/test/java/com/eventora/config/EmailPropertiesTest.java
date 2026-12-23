package com.eventora.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.config.EmailProperties.Mode;
import com.eventora.config.EmailProperties.Security;
import com.eventora.config.EmailProperties.Smtp;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/** The email settings: safe defaults, and a clear message at startup for a setting that can't work. */
class EmailPropertiesTest {

    private static final Smtp GMAIL = new Smtp("smtp.gmail.com", 587, "eventora.bookings@example.com", "app-password", null);

    @Test
    void offUnlessSetUp() {
        EmailProperties none = new EmailProperties(null, " ", null, null, null, null);

        assertThat(none.mode()).isEqualTo(Mode.OFF);
        assertThat(none.enabled()).isFalse();
        assertThat(none.from()).isNull();
        assertThat(none.appUrl()).isEqualTo("http://localhost:4200");
        assertThat(none.smtp().port()).isEqualTo(587);
        assertThat(none.smtp().security()).isEqualTo(Security.STARTTLS);
        assertThat(none.maxAge()).isEqualTo(Duration.ofDays(2));
        assertThat(none.poll()).isEqualTo(Duration.ofSeconds(30));
        // Log mode needs no mail server.
        assertThat(new EmailProperties(Mode.LOG, null, null, null, null, null).enabled()).isTrue();
    }

    @Test
    void sendsFromTheAddressGivenOrTheSmtpUser() throws Exception {
        EmailProperties fromUser = new EmailProperties(Mode.SMTP, "", "https://eventora.example.com/", GMAIL, null, null);
        assertThat(fromUser.sender().getAddress()).isEqualTo("eventora.bookings@example.com");
        assertThat(fromUser.sender().getPersonal()).isEqualTo("Eventora");
        assertThat(fromUser.appUrl()).isEqualTo("https://eventora.example.com");

        EmailProperties named = new EmailProperties(Mode.SMTP, "Asha's Events <asha@example.com>", null, GMAIL, null, null);
        assertThat(named.sender().getAddress()).isEqualTo("asha@example.com");
        assertThat(named.sender().getPersonal()).isEqualTo("Asha's Events");
    }

    @Test
    void refusesSettingsThatCannotWork() {
        assertThatThrownBy(() -> new EmailProperties(Mode.SMTP, "a@example.com", null,
                new Smtp(" ", null, null, null, null), null, null))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("MAIL_HOST");
        assertThatThrownBy(() -> new EmailProperties(Mode.SMTP, null, null,
                new Smtp("localhost", 1025, null, null, Security.NONE), null, null))
                .hasMessageContaining("MAIL_FROM");
        assertThatThrownBy(() -> new EmailProperties(Mode.SMTP, "not an address", null, GMAIL, null, null))
                .hasMessageContaining("MAIL_FROM");
        assertThatThrownBy(() -> new Smtp("smtp.example.com", 70000, null, null, null))
                .hasMessageContaining("MAIL_PORT");
        for (String url : new String[] {"eventora.example.com", "javascript:alert(1)", "ftp://example.com",
                "https://example.com/?a=1", "https://"}) {
            assertThatThrownBy(() -> new EmailProperties(Mode.LOG, null, url, null, null, null)).as(url)
                    .hasMessageContaining("EVENTORA_APP_URL");
        }
        assertThatThrownBy(() -> new EmailProperties(Mode.LOG, null, null, null, Duration.ZERO, null))
                .hasMessageContaining("max-age");
        // An app that doesn't send emails doesn't mind a half-filled mail server.
        assertThat(new EmailProperties(Mode.OFF, "not an address", null, new Smtp("", null, null, null, null), null, null)
                .enabled()).isFalse();
    }

    @Test
    void neverPrintsThePassword() {
        assertThat(GMAIL.toString()).contains("smtp.gmail.com").doesNotContain("app-password").contains("(hidden)");
        assertThat(new EmailProperties(Mode.SMTP, null, null, GMAIL, null, null).toString()).doesNotContain("app-password");
    }
}
