package com.eventora.config;

import com.eventora.auth.AuthUser;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.utils.SpringDocUtils;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * API docs at {@code /swagger-ui.html} (disabled in the prod profile). Use the "Authorize"
 * button with a token from {@code POST /api/auth/login}.
 */
@Configuration(proxyBeanMethods = false)
class OpenApiConfig {

    static {
        // AuthUser comes from the token, not from the request, so hide it from the docs.
        SpringDocUtils.getConfig().addRequestWrapperToIgnore(AuthUser.class);
    }

    @Bean
    OpenAPI eventoraOpenApi() {
        return new OpenAPI()
                .info(new Info().title("Eventora API").version("v1")
                        .description("Event planning and booking platform. Sample data is marked demo=true (DEMO DATA)."))
                .components(new Components().addSecuritySchemes("bearer",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")));
    }
}
