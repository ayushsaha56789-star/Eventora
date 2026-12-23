package com.eventora.config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.core.io.Resource;
import org.springframework.core.type.AnnotatedTypeMetadata;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.AndRequestMatcher;
import org.springframework.security.web.util.matcher.NegatedRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the built Angular app from the backend, so a deployment is one container on one address:
 * {@code /api/...} is the API and every other page is the app (see docs/DEPLOYMENT.md). Off unless
 * {@code EVENTORA_WEB_DIR} ({@code eventora.web.dir}) names the folder that holds the built
 * {@code index.html}; local development serves the app with {@code ng serve} instead.
 *
 * <ul>
 *   <li>A file that exists is sent as it is. Files with a content hash in their name never change,
 *       so browsers keep them for a year; everything else is checked again each time.</li>
 *   <li>An app page ({@code /vendors/marigold}, no dot in the last part) gets {@code index.html},
 *       and the app shows the page. A missing file, or anything under a server path such as
 *       {@code /api}, is a JSON 404.</li>
 *   <li>App pages carry a Content-Security-Policy that allows only the app's own scripts, plus the
 *       inline scripts in {@code index.html} by their SHA-256 hashes, read when the server starts.</li>
 * </ul>
 */
@Configuration(proxyBeanMethods = false)
@Conditional(FrontendConfig.WebDirSet.class)
class FrontendConfig {

    static final String WEB_DIR_PROPERTY = "eventora.web.dir";

    /**
     * First path segments that belong to the server, never to the app. Every controller and
     * actuator path starts with one of them (a test checks this), so the app's open security
     * rules can never reach the API.
     */
    static final List<String> SERVER_SEGMENTS =
            List.of("api", "actuator", "v3", "swagger-ui", "swagger-ui.html", "error", "webjars");

    /** File names Angular gives a content hash ({@code main-WW44K7OC.js}); fonts and other media are in {@code media/}. */
    private static final String[] HASHED_FILES = {"/main-*.js", "/chunk-*.js", "/polyfills-*.js", "/scripts-*.js", "/styles-*.css"};

    /** Inline scripts: a script element with a body and without a {@code src}. */
    private static final Pattern SCRIPT = Pattern.compile("<script\\b([^>]*)>([\\s\\S]*?)</script>", Pattern.CASE_INSENSITIVE);
    private static final Pattern SRC_ATTRIBUTE = Pattern.compile("\\bsrc\\s*=", Pattern.CASE_INSENSITIVE);

    /** The built app: where it is, and the Content-Security-Policy for its pages. */
    record FrontendSite(Path dir, String contentSecurityPolicy) {
    }

    @Bean
    FrontendSite frontendSite(Environment environment) throws IOException {
        Path dir = Path.of(environment.getRequiredProperty(WEB_DIR_PROPERTY).trim()).toAbsolutePath().normalize();
        Path index = dir.resolve("index.html");
        if (!Files.isRegularFile(index)) {
            throw new IllegalStateException("EVENTORA_WEB_DIR is " + dir + ", but there is no index.html in it. "
                    + "Point it at the built app (frontend/dist/eventora-frontend/browser), or leave it empty.");
        }
        return new FrontendSite(dir, contentSecurityPolicy(Files.readString(index, StandardCharsets.UTF_8)));
    }

    /**
     * The policy for app pages. The map tiles come from OpenStreetMap; everything else is the app's
     * own. Angular adds component styles at run time, so styles allow inline ones.
     */
    static String contentSecurityPolicy(String indexHtml) {
        StringBuilder scripts = new StringBuilder("'self'");
        for (String hash : inlineScriptHashes(indexHtml)) {
            scripts.append(' ').append(hash);
        }
        return "default-src 'self'; script-src " + scripts
                + "; style-src 'self' 'unsafe-inline'"
                + "; img-src 'self' data: blob: https://tile.openstreetmap.org"
                + "; connect-src 'self' https://tile.openstreetmap.org"
                + "; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
    }

    /**
     * {@code 'sha256-...'} for each inline script, as a browser computes it: HTML parsing turns
     * every CRLF and CR into LF before the hash is taken. The same as {@code frontend/scripts/csp-hashes.mjs}.
     */
    static List<String> inlineScriptHashes(String indexHtml) {
        String html = indexHtml.replace("\r\n", "\n").replace('\r', '\n');
        List<String> hashes = new ArrayList<>();
        Matcher m = SCRIPT.matcher(html);
        while (m.find()) {
            if (!SRC_ATTRIBUTE.matcher(m.group(1)).find() && !m.group(2).isEmpty()) {
                hashes.add("'sha256-" + Base64.getEncoder().encodeToString(sha256(m.group(2))) + "'");
            }
        }
        return hashes;
    }

    private static byte[] sha256(String text) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is missing from this Java runtime", e);
        }
    }

    /** True when a path (without the leading slash) is an app page that should get {@code index.html}. */
    static boolean isAppPage(String path) {
        String first = path.split("/", 2)[0].toLowerCase(Locale.ROOT);
        String last = path.substring(path.lastIndexOf('/') + 1);
        return !last.contains(".") && !SERVER_SEGMENTS.contains(first);
    }

    /**
     * Ordered first, so Spring Boot sees {@code /**} is taken and doesn't add its own (empty)
     * classpath static files there.
     */
    @Bean
    FrontendResources frontendResources(FrontendSite site) {
        return new FrontendResources(site);
    }

    static final class FrontendResources implements WebMvcConfigurer, Ordered {

        private final String root;

        FrontendResources(FrontendSite site) {
            String uri = site.dir().toUri().toString();
            this.root = uri.endsWith("/") ? uri : uri + "/";
        }

        @Override
        public int getOrder() {
            return Ordered.HIGHEST_PRECEDENCE;
        }

        @Override
        public void addViewControllers(ViewControllerRegistry registry) {
            // The resource handler can't serve an empty path, so the home page is forwarded to the file.
            registry.addViewController("/").setViewName("forward:/index.html");
        }

        @Override
        public void addResourceHandlers(ResourceHandlerRegistry registry) {
            CacheControl forAYear = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
            registry.addResourceHandler("/media/**")
                    .addResourceLocations(root + "media/")
                    .setCacheControl(forAYear);
            registry.addResourceHandler(HASHED_FILES)
                    .addResourceLocations(root)
                    .setCacheControl(forAYear);
            // index.html, the service worker, translations and images keep their names between
            // releases, so the browser checks them again (a cheap 304 while unchanged).
            registry.addResourceHandler("/**")
                    .addResourceLocations(root)
                    .setCacheControl(CacheControl.noCache())
                    .resourceChain(false)
                    .addResolver(new AppPageResolver());
        }
    }

    /** Sends {@code index.html} for app pages that aren't files; anything else that is missing stays missing. */
    static final class AppPageResolver extends PathResourceResolver {
        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource found = super.getResource(resourcePath, location);
            if (found != null || !isAppPage(resourcePath)) {
                return found;
            }
            return super.getResource("index.html", location);
        }
    }

    /**
     * Reading the app is open to everyone: GET and HEAD of any path outside the server paths.
     * PathPatternRequestMatcher reads the decoded path the same way Spring MVC does, so an encoded
     * spelling such as {@code /%61pi/admin} is still treated as {@code /api/admin} and goes to the
     * API rules in {@link SecurityConfig}. Every other request goes there too.
     */
    @Bean
    @Order(1)
    SecurityFilterChain frontendSecurityFilterChain(HttpSecurity http, FrontendSite site) throws Exception {
        PathPatternRequestMatcher.Builder paths = PathPatternRequestMatcher.withDefaults();
        List<RequestMatcher> serverPaths = new ArrayList<>();
        for (String segment : SERVER_SEGMENTS) {
            serverPaths.add(paths.matcher("/" + segment + "/**"));
        }
        RequestMatcher reads = new OrRequestMatcher(paths.matcher(HttpMethod.GET, "/**"), paths.matcher(HttpMethod.HEAD, "/**"));
        http
                .securityMatcher(new AndRequestMatcher(reads, new NegatedRequestMatcher(new OrRequestMatcher(serverPaths))))
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .headers(headers -> headers
                        // The resource handlers set Cache-Control for each kind of file.
                        .cacheControl(cache -> cache.disable())
                        .contentSecurityPolicy(csp -> csp.policyDirectives(site.contentSecurityPolicy()))
                        .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .permissionsPolicyHeader(permissions -> permissions.policy("camera=(), microphone=(), geolocation=()")));
        return http.build();
    }

    /** Matches when {@code eventora.web.dir} has a value. */
    static final class WebDirSet implements Condition {
        @Override
        public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
            return StringUtils.hasText(context.getEnvironment().getProperty(WEB_DIR_PROPERTY));
        }
    }
}
