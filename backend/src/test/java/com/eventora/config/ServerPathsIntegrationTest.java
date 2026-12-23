package com.eventora.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.support.IntegrationTest;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.servlet.mvc.method.RequestMappingInfoHandlerMapping;

/**
 * When the backend also serves the app, reading any path outside the server paths is open to
 * everyone (FrontendConfig). So every controller and actuator path must start with a server path:
 * a controller mapped anywhere else would skip the API's security rules.
 */
class ServerPathsIntegrationTest extends IntegrationTest {

    @Autowired
    private List<RequestMappingInfoHandlerMapping> mappings;

    @Test
    void everyEndpointIsUnderAServerPath() {
        Set<String> patterns = new TreeSet<>();
        mappings.forEach(mapping -> mapping.getHandlerMethods().keySet().forEach(info -> patterns.addAll(info.getPatternValues())));

        assertThat(patterns).contains("/api/home", "/actuator/health", "/error");
        assertThat(patterns).allSatisfy(pattern -> {
            String first = pattern.replaceFirst("^/", "").split("/", 2)[0];
            assertThat(FrontendConfig.SERVER_SEGMENTS).as(pattern).contains(first);
        });
    }
}
