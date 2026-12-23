package com.eventora.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.notification.Notification;
import com.eventora.notification.NotificationRepository;
import com.eventora.notification.NotificationType;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Text the server writes, in the reader's language: notifications follow the Accept-Language
 * header, and booking history notes carry a code instead of an English sentence.
 */
class ServerTextLanguageIntegrationTest extends BookingTestSupport {

    @Autowired
    NotificationRepository notifications;

    @Autowired
    DataSource dataSource;

    JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
    }

    @Test
    void notificationsAreWrittenInTheLanguageTheAppAsksFor() throws Exception {
        String customer = customer();
        String marigold = vendor(MARIGOLD_LOGIN);
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD,
                packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00");
        String ref = JsonPath.read(getAs("/api/bookings/" + id, customer).andReturn().getResponse()
                .getContentAsString(), "$.data.booking.bookingRef");
        postEmpty("/api/bookings/" + id + "/accept", marigold).andExpect(status().isOk());

        // No header, or a language other than Hindi: English, as before.
        for (String language : new String[] {null, "en-IN,en;q=0.9", "fr"}) {
            notificationsIn(customer, language)
                    .andExpect(jsonPath("$.data.items[0].type").value("BOOKING_ACCEPTED"))
                    .andExpect(jsonPath("$.data.items[0].title").value("Booking " + ref + " accepted"))
                    .andExpect(jsonPath("$.data.items[0].body").value(
                            "Marigold Moments Decor accepted your request for ₹8,500. They will confirm it next."));
        }
        notificationsIn(customer, "hi")
                .andExpect(jsonPath("$.data.items[0].title").value("बुकिंग " + ref + " स्वीकार हुई"))
                .andExpect(jsonPath("$.data.items[0].body").value(
                        "Marigold Moments Decor ने आपका अनुरोध ₹8,500 में स्वीकार कर लिया है। अब वे इसे पक्का करेंगे।"));

        // The vendor's "new request" too, with the event and its day.
        String vendorTitle = "नया बुकिंग अनुरोध " + ref;
        List<String> vendorBodies = JsonPath.read(notificationsIn(marigold, "hi-IN,hi;q=0.9,en;q=0.8")
                .andReturn().getResponse().getContentAsString(),
                "$.data.items[?(@.title == '" + vendorTitle + "')].body");
        assertThat(vendorBodies).hasSize(1);
        assertThat(vendorBodies.getFirst()).startsWith("Test Customer ने ").contains(" को Test party के लिए \"Birthday Balloon Setup\" माँगा है।");

        // Marking one as read answers in the same language.
        Number newest = JsonPath.read(notificationsIn(customer, null).andReturn().getResponse().getContentAsString(),
                "$.data.items[0].id");
        mvc.perform(post("/api/notifications/" + newest + "/read").header(HttpHeaders.AUTHORIZATION, customer)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "hi"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("बुकिंग " + ref + " स्वीकार हुई"))
                .andExpect(jsonPath("$.data.read").value(true));

        // The English text is stored as well, with the code and its values.
        Notification stored = notifications.findById(newest.longValue()).orElseThrow();
        assertThat(stored.getMessageKey()).isEqualTo("booking.accepted");
        assertThat(stored.getTitle()).isEqualTo("Booking " + ref + " accepted");
        assertThat(stored.getMessageArgs()).containsExactly("text:ref=" + ref, "text:business=Marigold Moments Decor",
                "money:amount=8500.00");
    }

    @Test
    void notificationsWithoutAKnownCodeAreShownAsStored() throws Exception {
        String customer = customer();
        Number userId = JsonPath.read(getAs("/api/auth/me", customer).andReturn().getResponse().getContentAsString(),
                "$.data.id");
        // From before message codes existed, and from a code this version doesn't know.
        notifications.save(new Notification(userId.longValue(), NotificationType.MESSAGE_RECEIVED,
                "An older notice", "Written in English only.", "/app", null));
        Notification unknown = new Notification(userId.longValue(), NotificationType.MESSAGE_RECEIVED,
                "A newer notice", "Its code is not known here.", "/app", null);
        unknown.setMessageKey("something.new");
        unknown.setMessageArgs(List.of("text:ref=EV-1"));
        notifications.save(unknown);

        notificationsIn(customer, "hi")
                .andExpect(jsonPath("$.data.items[*].title", contains("A newer notice", "An older notice")))
                .andExpect(jsonPath("$.data.items[*].body",
                        contains("Its code is not known here.", "Written in English only.")));
    }

    @Test
    void historyNotesAboutQuotationsAreCodesAndKeepOnlyTheCustomersWords() throws Exception {
        String customer = customer();
        String sugarloom = vendor(SUGARLOOM_LOGIN);
        long event = createEvent(customer, nextDate(), 20);
        long declined = request(customer, event, SUGARLOOM, null, null, null);
        long first = quote(sugarloom, declined, "3000", "0");
        postJson("/api/quotations/" + first + "/decline", customer, """
                {"reason":"Over our budget.\\nSorry!"}""").andExpect(status().isOk());

        getAs("/api/bookings/" + declined + "/history", customer)
                .andExpect(jsonPath("$.data[*].toStatus", contains("REQUESTED", "QUOTATION_SENT", "REJECTED")))
                .andExpect(jsonPath("$.data[1].noteCode").value("QUOTATION_SENT"))
                .andExpect(jsonPath("$.data[1].quotationVersion").value(1))
                .andExpect(jsonPath("$.data[1].note").doesNotExist())
                .andExpect(jsonPath("$.data[2].noteCode").value("QUOTATION_DECLINED"))
                .andExpect(jsonPath("$.data[2].quotationVersion").value(1))
                .andExpect(jsonPath("$.data[2].note").value("Over our budget.\nSorry!"))
                .andExpect(jsonPath("$.data[0].noteCode").doesNotExist());

        long accepted = request(customer, event, SUGARLOOM, null, null, null);
        quote(sugarloom, accepted, "4000", "1000");
        long second = quote(sugarloom, accepted, "4500", "1500");
        postEmpty("/api/quotations/" + second + "/accept", customer).andExpect(status().isOk());
        getAs("/api/bookings/" + accepted, sugarloom)
                .andExpect(jsonPath("$.data.history[*].noteCode",
                        contains(null, "QUOTATION_SENT", "QUOTATION_SENT", "QUOTATION_ACCEPTED")))
                .andExpect(jsonPath("$.data.history[*].quotationVersion", contains(null, 1, 2, 2)));

        // The revised quotation with an advance, as the customer reads it in Hindi.
        notificationsIn(customer, "hi")
                .andExpect(jsonPath("$.data.items[0].type").value("QUOTATION_SENT"))
                .andExpect(jsonPath("$.data.items[0].body").value(
                        "Sugarloom Bakehouse ने ₹4,500 का कोटेशन भेजा है, जिसमें ₹1,500 एडवांस है। यह "
                                + com.eventora.notification.NotificationTexts.day(today().plusDays(7),
                                com.eventora.notification.NotificationTexts.HINDI) + " तक मान्य है।"));
    }

    @Test
    void theMigrationGivesOldEnglishNotesTheirCode() throws Exception {
        String customer = customer();
        long id = request(customer, createEvent(customer, nextDate(), 20), SUGARLOOM, null, null, null);
        Map<String, String> notes = new java.util.LinkedHashMap<>();
        notes.put("QUOTATION_SENT", "Quotation v3 sent");
        notes.put("ACCEPTED", "Quotation v3 accepted");
        notes.put("REJECTED", "Quotation v12 declined: Too costly.\nSorry");
        notes.put("CANCELLED", "Quotation v1 sent");
        notes.put("COMPLETED", "Quotation v2 accepted, thanks");
        for (Map.Entry<String, String> note : notes.entrySet()) {
            jdbc.update("INSERT INTO booking_status_history (booking_id, to_status, note, created_at) VALUES (?, ?, ?, now())",
                    id, note.getKey(), note.getValue());
        }
        jdbc.update("INSERT INTO booking_status_history (booking_id, to_status, note, created_at) VALUES (?, 'REJECTED', ?, now())",
                id, "We are fully booked.");

        for (String update : updatesOf("db/migration/V9__server_text_codes.sql")) {
            jdbc.update(update);
        }

        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT to_status, note, note_code, quotation_version FROM booking_status_history
                WHERE booking_id = ? AND to_status <> 'REQUESTED' ORDER BY id""", id);
        assertThat(rows).extracting(r -> r.get("note_code")).containsExactly(
                "QUOTATION_SENT", "QUOTATION_ACCEPTED", "QUOTATION_DECLINED", null, null, null);
        assertThat(rows).extracting(r -> r.get("quotation_version")).containsExactly(3, 3, 12, null, null, null);
        assertThat(rows).extracting(r -> r.get("note")).containsExactly(null, null, "Too costly.\nSorry",
                "Quotation v1 sent", "Quotation v2 accepted, thanks", "We are fully booked.");

        // A code always comes with a version, and only known codes are stored.
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO booking_status_history (booking_id, to_status, note_code, created_at)
                VALUES (?, 'QUOTATION_SENT', 'QUOTATION_SENT', now())""", id))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO booking_status_history (booking_id, to_status, note_code, quotation_version, created_at)
                VALUES (?, 'QUOTATION_SENT', 'SOMETHING', 1, now())""", id))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private ResultActions notificationsIn(String auth, String language) throws Exception {
        var request = get("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth);
        if (language != null) {
            request.header(HttpHeaders.ACCEPT_LANGUAGE, language);
        }
        return mvc.perform(request).andExpect(status().isOk());
    }

    /** The UPDATE statements of a migration, without its comments. */
    private static List<String> updatesOf(String path) throws Exception {
        String sql = new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8)
                .replaceAll("(?m)^\\s*--.*$", "");
        List<String> updates = Arrays.stream(sql.split(";")).map(String::trim)
                .filter(s -> s.startsWith("UPDATE")).toList();
        assertThat(updates).hasSize(3);
        return updates;
    }
}
