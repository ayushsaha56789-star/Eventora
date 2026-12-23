package com.eventora.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.payment.PaymentMethod;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** The notification texts in English and Hindi, and how they are put together. */
class NotificationTextsTest {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z]+)}");
    private static final Locale HINDI = NotificationTexts.HINDI;

    @Test
    void englishAndHindiHaveTheSameTextsWithTheSamePlaceholders() throws Exception {
        Properties en = load("i18n/notifications.properties");
        Properties hi = load("i18n/notifications_hi.properties");

        assertThat(hi.stringPropertyNames()).isEqualTo(en.stringPropertyNames());
        for (String key : en.stringPropertyNames()) {
            assertThat(placeholders(hi.getProperty(key))).as(key).isEqualTo(placeholders(en.getProperty(key)));
            for (String text : List.of(en.getProperty(key), hi.getProperty(key))) {
                assertThat(text).as(key).isNotBlank();
                // Nothing left once the placeholders are taken out: no stray or misspelt braces.
                assertThat(PLACEHOLDER.matcher(text).replaceAll("")).as(key).doesNotContain("{", "}");
            }
            if (key.endsWith(".title")) {
                assertThat(en).as(key).containsKey(key.replaceFirst("\\.title$", ".body"));
                assertThat(en.getProperty(key).length()).as(key).isLessThanOrEqualTo(120);
            }
        }
        for (PaymentMethod method : PaymentMethod.values()) {
            assertThat(en).containsKey("method." + method.name());
        }
    }

    @Test
    void writesTheMessageInTheReadersLanguage() {
        List<String> args = NotificationMessage.of("booking.accepted").text("ref", "EV-2027-0001")
                .text("business", "Marigold Moments").money("amount", new BigDecimal("12500.00")).args();

        assertThat(NotificationTexts.render("booking.accepted", args, Locale.ROOT)).hasValue(new NotificationTexts.Text(
                "Booking EV-2027-0001 accepted",
                "Marigold Moments accepted your request for ₹12,500. They will confirm it next."));
        assertThat(NotificationTexts.render("booking.accepted", args, HINDI)).hasValue(new NotificationTexts.Text(
                "बुकिंग EV-2027-0001 स्वीकार हुई",
                "Marigold Moments ने आपका अनुरोध ₹12,500 में स्वीकार कर लिया है। अब वे इसे पक्का करेंगे।"));
        // Any language other than Hindi reads English.
        assertThat(NotificationTexts.render("booking.accepted", args, Locale.FRENCH))
                .isEqualTo(NotificationTexts.render("booking.accepted", args, Locale.ROOT));
    }

    @Test
    void writesDatesAndPaymentMethodsInTheReadersLanguage() {
        List<String> confirmed = NotificationMessage.of("booking.confirmed").text("ref", "EV-1")
                .text("business", "Lumen Lane").date("day", LocalDate.of(2027, 3, 12)).args();
        assertThat(NotificationTexts.render("booking.confirmed", confirmed, Locale.ROOT).orElseThrow().body())
                .isEqualTo("Lumen Lane confirmed your booking for 12 Mar 2027.");
        assertThat(NotificationTexts.render("booking.confirmed", confirmed, HINDI).orElseThrow().body())
                .isEqualTo("Lumen Lane ने 12 मार्च 2027 के लिए आपकी बुकिंग पक्की कर दी है।");

        List<String> paid = NotificationMessage.of("payment.recordedByVendor").text("ref", "EV-1")
                .text("business", "Lumen Lane").money("amount", new BigDecimal("1250000.50"))
                .method("method", PaymentMethod.BANK_TRANSFER).args();
        assertThat(NotificationTexts.render("payment.recordedByVendor", paid, Locale.ROOT).orElseThrow().body())
                .isEqualTo("Lumen Lane recorded a payment of ₹12,50,000.50 (bank transfer).");
        assertThat(NotificationTexts.render("payment.recordedByVendor", paid, HINDI).orElseThrow().body())
                .isEqualTo("Lumen Lane ने ₹12,50,000.50 का भुगतान (बैंक ट्रांसफ़र) दर्ज किया है।");
    }

    @Test
    void valuesAreShownAsWrittenAndFilledInOnePass() {
        List<String> args = NotificationMessage.of("message.received").text("ref", "EV-1")
                .text("who", "Asha {ref}").text("message", "Price: $5 = {amount}\\1, 50% off?").args();

        assertThat(NotificationTexts.render("message.received", args, Locale.ROOT).orElseThrow())
                .isEqualTo(new NotificationTexts.Text("New message about EV-1", "Asha {ref}: Price: $5 = {amount}\\1, 50% off?"));
    }

    @Test
    void anUnknownCodeOrAMissingOrUnreadableValueGivesNothing() {
        List<String> complete = NotificationMessage.of("booking.completed").text("ref", "EV-1").text("business", "X").args();
        assertThat(NotificationTexts.render("booking.completed", complete, HINDI)).isPresent();

        assertThat(NotificationTexts.render(null, complete, Locale.ROOT)).isEmpty();
        assertThat(NotificationTexts.render("booking.nonsense", complete, Locale.ROOT)).isEmpty();
        assertThat(NotificationTexts.render("booking.completed", List.of("text:ref=EV-1"), Locale.ROOT)).isEmpty();
        assertThat(NotificationTexts.render("booking.completed", List.of("text:ref=EV-1", "text:business=X",
                "money:amount=lots"), Locale.ROOT)).isEmpty();
        assertThat(NotificationTexts.render("booking.completed", List.of("text:ref=EV-1", "text:business=X",
                "colour:hue=red"), Locale.ROOT)).isEmpty();
        assertThat(NotificationTexts.render("booking.completed", List.of("no separator"), Locale.ROOT)).isEmpty();
        // A method without a text of its own is written in lower case.
        List<String> unknownMethod = List.of("text:ref=EV-1", "text:business=X", "money:amount=10", "method:method=BARTER");
        assertThat(NotificationTexts.render("payment.recordedByVendor", unknownMethod, Locale.ROOT).orElseThrow().body())
                .isEqualTo("X recorded a payment of ₹10 (barter).");
    }

    @Test
    void writesRupeesTheIndianWay() {
        assertThat(NotificationTexts.rupees(new BigDecimal("0"))).isEqualTo("₹0");
        assertThat(NotificationTexts.rupees(new BigDecimal("999.00"))).isEqualTo("₹999");
        assertThat(NotificationTexts.rupees(new BigDecimal("1000"))).isEqualTo("₹1,000");
        assertThat(NotificationTexts.rupees(new BigDecimal("12500.5"))).isEqualTo("₹12,500.50");
        assertThat(NotificationTexts.rupees(new BigDecimal("150000.00"))).isEqualTo("₹1,50,000");
        assertThat(NotificationTexts.rupees(new BigDecimal("10000000"))).isEqualTo("₹1,00,00,000");
        assertThat(NotificationTexts.rupees(new BigDecimal("123456789.99"))).isEqualTo("₹12,34,56,789.99");
    }

    @Test
    void picksHindiOnlyWhenTheReaderPrefersIt() {
        assertThat(NotificationTexts.fromAcceptLanguage(null)).isEqualTo(Locale.ROOT);
        assertThat(NotificationTexts.fromAcceptLanguage("")).isEqualTo(Locale.ROOT);
        assertThat(NotificationTexts.fromAcceptLanguage("hi")).isEqualTo(HINDI);
        assertThat(NotificationTexts.fromAcceptLanguage("hi-IN,hi;q=0.9,en;q=0.8")).isEqualTo(HINDI);
        assertThat(NotificationTexts.fromAcceptLanguage("en-IN,en;q=0.9,hi;q=0.8")).isEqualTo(Locale.ROOT);
        assertThat(NotificationTexts.fromAcceptLanguage("fr-FR")).isEqualTo(Locale.ROOT);
        assertThat(NotificationTexts.fromAcceptLanguage("not a ;; header q=")).isEqualTo(Locale.ROOT);
        assertThat(NotificationTexts.localeOf("hi")).isEqualTo(HINDI);
        assertThat(NotificationTexts.localeOf((String) null)).isEqualTo(Locale.ROOT);
    }

    @Test
    void messagesKeepTheirValuesShortAndNamesPlain() {
        String longText = "x".repeat(800);
        String stored = NotificationMessage.of("message.received").text("message", longText).args().getFirst();
        assertThat(stored).startsWith("text:message=x").endsWith("…");
        assertThat(stored.length()).isEqualTo("text:message=".length() + NotificationMessage.MAX_VALUE);

        assertThat(NotificationMessage.of("x").text("ref", null).args()).isEmpty();
        assertThatThrownBy(() -> NotificationMessage.of("x").text("re=f", "1"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void writesTheLinesOfAnEmail() {
        assertThat(NotificationTexts.phrase("email.open", Locale.ROOT, Map.of("url", "https://example.com/app/bookings/1")))
                .hasValue("Open it in Eventora: https://example.com/app/bookings/1");
        assertThat(NotificationTexts.phrase("email.open", HINDI, Map.of("url", "https://example.com/a")))
                .hasValue("Eventora में खोलें: https://example.com/a");
        assertThat(NotificationTexts.phrase("email.open", Locale.ROOT, Map.of())).isEmpty();
        assertThat(NotificationTexts.phrase("email.nonsense", Locale.ROOT, Map.of("url", "u"))).isEmpty();
    }

    private static Properties load(String path) throws Exception {
        Properties properties = new Properties();
        try (InputStream in = NotificationTextsTest.class.getClassLoader().getResourceAsStream(path)) {
            assertThat(in).as(path).isNotNull();
            properties.load(new InputStreamReader(in, StandardCharsets.UTF_8));
        }
        return properties;
    }

    private static Set<String> placeholders(String text) {
        Set<String> names = new TreeSet<>();
        Matcher m = PLACEHOLDER.matcher(text);
        while (m.find()) {
            names.add(m.group(1));
        }
        return names;
    }
}
