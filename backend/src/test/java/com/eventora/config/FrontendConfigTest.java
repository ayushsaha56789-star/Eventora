package com.eventora.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import org.junit.jupiter.api.Test;

/** Which paths are app pages, and the script hashes in the Content-Security-Policy. */
class FrontendConfigTest {

    @Test
    void appPagesAreRoutesWithoutAFileExtensionOutsideTheServerPaths() {
        assertThat(FrontendConfig.isAppPage("")).isTrue();
        assertThat(FrontendConfig.isAppPage("vendors/marigold-decor")).isTrue();
        assertThat(FrontendConfig.isAppPage("bookings/12/")).isTrue();
        assertThat(FrontendConfig.isAppPage("apiary")).isTrue();

        assertThat(FrontendConfig.isAppPage("chunk-ABCD1234.js")).isFalse();
        assertThat(FrontendConfig.isAppPage("images/vendors/cover.webp")).isFalse();
        for (String server : new String[] {"api", "api/vendors", "API/admin/stats", "actuator/health", "v3/api-docs",
                "swagger-ui/index", "error", "webjars/x"}) {
            assertThat(FrontendConfig.isAppPage(server)).as(server).isFalse();
        }
    }

    @Test
    void everyInlineScriptIsHashedAsTheBrowserSeesIt() throws Exception {
        String html = "<head><script>\r\n  theme();\r\n</script>"
                + "<script src=\"main-ABCD1234.js\" type=\"module\"></script>"
                + "<SCRIPT type=\"text/javascript\">lang();</SCRIPT><script></script></head>";
        assertThat(FrontendConfig.inlineScriptHashes(html)).containsExactly(hash("\n  theme();\n"), hash("lang();"));
        assertThat(FrontendConfig.contentSecurityPolicy(html))
                .startsWith("default-src 'self'; script-src 'self' " + hash("\n  theme();\n") + " " + hash("lang();") + "; ")
                .contains("object-src 'none'", "frame-ancestors 'none'", "img-src 'self' data: blob: https://tile.openstreetmap.org")
                .doesNotContain("unsafe-eval");
        assertThat(FrontendConfig.contentSecurityPolicy("<html></html>")).contains("script-src 'self'; ");
    }

    private static String hash(String script) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(script.getBytes(StandardCharsets.UTF_8));
        return "'sha256-" + Base64.getEncoder().encodeToString(digest) + "'";
    }
}
