package com.eventora.notification.email;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.config.EmailProperties;
import com.eventora.config.EmailProperties.Mode;
import com.eventora.config.EmailProperties.Security;
import com.eventora.config.EmailProperties.Smtp;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Properties;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailException;

/** Sending through SMTP, against a small stand-in mail server on this machine. */
class SmtpEmailSenderTest {

    private ServerSocket server;

    @AfterEach
    void stop() throws Exception {
        if (server != null) {
            server.close();
        }
    }

    @Test
    void sendsAPlainTextEmailInUtf8() throws Exception {
        CompletableFuture<Received> received = serveOne(false);
        EmailSender sender = new SmtpEmailSender(settings("Eventora <bookings@example.com>", null, null));

        sender.send(new OutgoingEmail("asha@example.com", "बुकिंग EV-2027-0001 स्वीकार हुई",
                "Marigold Moments ने आपका अनुरोध ₹12,500 में स्वीकार कर लिया है।\n\n.A line that starts with a dot\n"));

        Received mail = received.get(10, TimeUnit.SECONDS);
        assertThat(mail.from()).isEqualTo("<bookings@example.com>");
        assertThat(mail.to()).isEqualTo("<asha@example.com>");
        MimeMessage message = mail.message();
        assertThat(message.getSubject()).isEqualTo("बुकिंग EV-2027-0001 स्वीकार हुई");
        assertThat(((InternetAddress) message.getFrom()[0]).getPersonal()).isEqualTo("Eventora");
        assertThat(message.getContentType()).startsWith("text/plain").containsIgnoringCase("charset=UTF-8");
        assertThat(((String) message.getContent()).replace("\r\n", "\n"))
                .isEqualTo("Marigold Moments ने आपका अनुरोध ₹12,500 में स्वीकार कर लिया है।\n\n.A line that starts with a dot\n");
        assertThat(message.getHeader("Auto-Submitted")).containsExactly("auto-generated");
        assertThat(mail.auth()).isNull();
    }

    @Test
    void logsInWhenGivenAUserName() throws Exception {
        CompletableFuture<Received> received = serveOne(true);
        new SmtpEmailSender(settings(null, "eventora@example.com", "app-password"))
                .send(new OutgoingEmail("asha@example.com", "Hello", "Body"));

        Received mail = received.get(10, TimeUnit.SECONDS);
        // AUTH PLAIN: [who to act as] NUL user name NUL password.
        assertThat(mail.auth()).endsWith("\0eventora@example.com\0app-password");
        assertThat(mail.from()).isEqualTo("<eventora@example.com>");
    }

    @Test
    void failsWhenTheServerCannotBeReached() throws Exception {
        int port;
        try (ServerSocket free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            port = free.getLocalPort();
        }
        EmailProperties properties = new EmailProperties(Mode.SMTP, "bookings@example.com", null,
                new Smtp("127.0.0.1", port, null, null, Security.NONE), null, null);

        assertThatThrownBy(() -> new SmtpEmailSender(properties).send(new OutgoingEmail("asha@example.com", "Hi", "Body")))
                .isInstanceOf(MailException.class);
    }

    @Test
    void keepsTheSubjectToOneLine() {
        OutgoingEmail email = new OutgoingEmail("a@example.com", "New message\r\nBcc: someone@example.com\tnow", "x");
        assertThat(email.subject()).isEqualTo("New message Bcc: someone@example.com now");
        assertThat(new OutgoingEmail("a@example.com", "x".repeat(400), "x").subject()).hasSize(OutgoingEmail.MAX_SUBJECT);
        assertThat(new OutgoingEmail("a@example.com", null, "x").subject()).isEmpty();
    }

    private EmailProperties settings(String from, String username, String password) {
        return new EmailProperties(Mode.SMTP, from, null,
                new Smtp("127.0.0.1", server.getLocalPort(), username, password, Security.NONE), null, null);
    }

    record Received(String from, String to, String auth, MimeMessage message) {}

    /** Starts a stand-in server that takes one email (just enough SMTP for that) and hands it over. */
    private CompletableFuture<Received> serveOne(boolean askToLogIn) throws Exception {
        server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
        server.setSoTimeout(10_000);
        return CompletableFuture.supplyAsync(() -> {
            try (Socket socket = server.accept()) {
                socket.setSoTimeout(10_000);
                BufferedReader in = new BufferedReader(
                        new InputStreamReader(socket.getInputStream(), StandardCharsets.ISO_8859_1));
                OutputStream out = socket.getOutputStream();
                String from = null;
                String to = null;
                String auth = null;
                byte[] data = null;
                reply(out, "220 stand-in ESMTP");
                for (String line = in.readLine(); line != null; line = in.readLine()) {
                    String command = line.toUpperCase();
                    if (command.startsWith("EHLO")) {
                        reply(out, askToLogIn ? "250-stand-in\r\n250 AUTH PLAIN" : "250 stand-in");
                    } else if (command.startsWith("AUTH PLAIN")) {
                        String initial = line.length() > "AUTH PLAIN".length() ? line.substring(11).trim() : "";
                        if (initial.isEmpty()) {
                            reply(out, "334 ");
                            initial = in.readLine();
                        }
                        auth = new String(Base64.getDecoder().decode(initial), StandardCharsets.UTF_8);
                        reply(out, "235 2.7.0 Accepted");
                    } else if (command.startsWith("MAIL FROM:")) {
                        from = line.substring(10).trim().split(" ")[0];
                        reply(out, "250 OK");
                    } else if (command.startsWith("RCPT TO:")) {
                        to = line.substring(8).trim();
                        reply(out, "250 OK");
                    } else if (command.equals("DATA")) {
                        reply(out, "354 Go ahead");
                        List<String> lines = new ArrayList<>();
                        for (String d = in.readLine(); !".".equals(d); d = in.readLine()) {
                            lines.add(d.startsWith("..") ? d.substring(1) : d);
                        }
                        data = String.join("\r\n", lines).concat("\r\n").getBytes(StandardCharsets.ISO_8859_1);
                        reply(out, "250 Queued");
                    } else if (command.equals("QUIT")) {
                        reply(out, "221 Bye");
                        break;
                    } else {
                        reply(out, "250 OK");
                    }
                }
                MimeMessage message = new MimeMessage(Session.getInstance(new Properties()), new ByteArrayInputStream(data));
                return new Received(from, to, auth, message);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        });
    }

    private static void reply(OutputStream out, String text) throws Exception {
        out.write((text + "\r\n").getBytes(StandardCharsets.US_ASCII));
        out.flush();
    }
}
