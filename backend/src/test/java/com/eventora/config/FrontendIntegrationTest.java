package com.eventora.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.EmbeddedPostgresConfiguration;
import com.jayway.jsonpath.JsonPath;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Comparator;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The backend serving the built app (EVENTORA_WEB_DIR), as in a one-container deployment: app
 * pages get index.html with the security headers, files are cached by kind, and the API's rules
 * are unchanged. Its own Spring context, on the same embedded database as the other tests.
 */
@SpringBootTest(properties = "eventora.demo-data.enabled=false")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(EmbeddedPostgresConfiguration.class)
class FrontendIntegrationTest {

    /** The theme script in a built index.html, with Windows line endings as a checkout can have. */
    private static final String INLINE_SCRIPT = "\r\n  document.documentElement.dataset.mode = 'light';\r\n";
    private static final String INDEX_HTML = "<!doctype html>\r\n<html lang=\"en\">\r\n<head>\r\n"
            + "<script>" + INLINE_SCRIPT + "</script>\r\n"
            + "<script src=\"main-ABCD1234.js\" type=\"module\"></script>\r\n"
            + "</head>\r\n<body><ev-root></ev-root></body>\r\n</html>\r\n";
    private static final String A_YEAR = "max-age=31536000, public, immutable";

    private static Path web;

    @Autowired
    private MockMvc mvc;

    @DynamicPropertySource
    static void webDir(DynamicPropertyRegistry registry) throws IOException {
        Path parent = Files.createTempDirectory("eventora-web-test");
        // A file next to the app folder, which must never be reachable through it.
        Files.writeString(parent.resolve("outside.txt"), "not for the web");
        web = Files.createDirectory(parent.resolve("browser"));
        Files.writeString(web.resolve("index.html"), INDEX_HTML);
        Files.writeString(web.resolve("main-ABCD1234.js"), "console.log('app');");
        Files.writeString(web.resolve("ngsw.json"), "{\"configVersion\":1}");
        Files.createDirectory(web.resolve("media"));
        Files.write(web.resolve("media").resolve("inter-latin-KXYZ9876.woff2"), new byte[] {1, 2, 3});
        Files.createDirectory(web.resolve("i18n"));
        Files.writeString(web.resolve("i18n").resolve("hi.json"), "{\"app\":{}}");
        registry.add(FrontendConfig.WEB_DIR_PROPERTY, web::toString);
    }

    @AfterAll
    static void removeWebDir() throws IOException {
        try (Stream<Path> files = Files.walk(web.getParent())) {
            files.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        }
    }

    @Test
    void appPagesGetIndexHtmlWithTheSecurityHeaders() throws Exception {
        for (String page : new String[] {"/vendors/marigold-decor", "/bookings/12", "/account", "/index.html"}) {
            mvc.perform(get(page))
                    .andExpect(status().isOk())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
                    .andExpect(content().string(INDEX_HTML))
                    .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-cache"))
                    .andExpect(header().string("Content-Security-Policy", expectedPolicy()))
                    .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"))
                    .andExpect(header().string("Permissions-Policy", "camera=(), microphone=(), geolocation=()"))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                    .andExpect(header().string("X-Frame-Options", "DENY"));
        }
        mvc.perform(head("/vendors/marigold-decor"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-cache"));
        // MockMvc doesn't follow forwards; in the server the forward serves index.html as above.
        mvc.perform(get("/"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/index.html"))
                .andExpect(header().string("Content-Security-Policy", expectedPolicy()));
    }

    @Test
    void filesWithAHashAreKeptForAYearAndTheRestAreCheckedAgain() throws Exception {
        mvc.perform(get("/main-ABCD1234.js"))
                .andExpect(status().isOk())
                .andExpect(content().string("console.log('app');"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, A_YEAR));
        mvc.perform(get("/media/inter-latin-KXYZ9876.woff2"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, A_YEAR));
        for (String file : new String[] {"/ngsw.json", "/i18n/hi.json"}) {
            mvc.perform(get(file))
                    .andExpect(status().isOk())
                    .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-cache"))
                    .andExpect(header().exists(HttpHeaders.LAST_MODIFIED));
        }
    }

    @Test
    void aMissingFileIsAJson404NotTheApp() throws Exception {
        for (String file : new String[] {"/chunk-MISSING1.js", "/images/nothing.png", "/i18n/fr.json", "/media/gone.woff2"}) {
            mvc.perform(get(file))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        }
    }

    @Test
    void nothingOutsideTheAppFolderCanBeRead() throws Exception {
        for (String path : new String[] {"/../outside.txt", "/%2e%2e/outside.txt", "/media/..%2Foutside.txt"}) {
            String body = mvc.perform(get(URI.create(path))).andReturn().getResponse().getContentAsString();
            assertThat(body).as(path).doesNotContain("not for the web");
        }
    }

    @Test
    void theApiKeepsItsOwnRules() throws Exception {
        mvc.perform(get("/api/home")).andExpect(status().isOk()).andExpect(jsonPath("$.data").exists());
        // A path under /api is never an app page, and never open.
        mvc.perform(get("/api/no-such-thing"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("Content-Security-Policy"));
        // An encoded spelling of /api is still /api, so the app's open rules don't apply to it.
        mvc.perform(get(URI.create("/%61pi/admin/stats")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
        mvc.perform(get(URI.create("/API/admin/stats"))).andExpect(status().isNotFound());

        String token = registerCustomer();
        mvc.perform(get("/api/no-such-thing").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(get(URI.create("/%61pi/admin/stats")).header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isForbidden());
        for (String server : new String[] {"/actuator/env", "/error/x", "/webjars/x"}) {
            mvc.perform(get(server)).andExpect(status().isUnauthorized());
        }
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        // The host's health check (render.yaml): up while the app runs, whatever the database does.
        mvc.perform(get("/actuator/health/liveness"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void onlyReadingTheAppIsOpen() throws Exception {
        for (String page : new String[] {"/", "/vendors/marigold-decor", "/index.html"}) {
            mvc.perform(post(page)).andExpect(status().isUnauthorized());
        }
    }

    @Test
    void theServerWontStartWithoutTheBuiltApp() throws IOException {
        Path empty = Files.createTempDirectory("eventora-web-empty");
        try {
            MockEnvironment environment = new MockEnvironment()
                    .withProperty(FrontendConfig.WEB_DIR_PROPERTY, empty.toString());
            assertThat(catchThrowable(() -> new FrontendConfig().frontendSite(environment)))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("no index.html");
        } finally {
            Files.delete(empty);
        }
    }

    private static String expectedPolicy() throws Exception {
        String hash = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
                .digest(INLINE_SCRIPT.replace("\r\n", "\n").getBytes(StandardCharsets.UTF_8)));
        return "default-src 'self'; script-src 'self' 'sha256-" + hash + "'; style-src 'self' 'unsafe-inline'; "
                + "img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://tile.openstreetmap.org; "
                + "font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
    }

    private String registerCustomer() throws Exception {
        String email = "web-" + UUID.randomUUID().toString().substring(0, 8) + "@example.test";
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"Web Test","email":"%s","password":"Passw0rd!","city":"Pune"}
                        """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.accessToken");
    }
}
