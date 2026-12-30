package com.eventora.common.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.support.IntegrationTest;
import java.util.Objects;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The driver is set to leave the row's values out of database errors (logServerErrorDetail, B7
 * security review), so a logged constraint violation names the constraint but never, say, the
 * email address that clashed.
 */
class DatabaseErrorDetailIntegrationTest extends IntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void aConstraintViolationNamesTheConstraintButNotTheValues() throws Exception {
        String email = uniqueEmail("detail");
        registerCustomer(email);

        DataIntegrityViolationException ex = catchThrowableOfType(DataIntegrityViolationException.class,
                () -> jdbc.update("update users set email = ? where email = ?", DemoDataSeeder.CUSTOMER_EMAIL, email));

        String driverMessage = ex.getMostSpecificCause().getMessage();
        assertThat(GlobalExceptionHandler.constraintName(driverMessage)).isEqualTo("ux_users_email");
        assertThat(driverMessage).doesNotContain(DemoDataSeeder.CUSTOMER_EMAIL).doesNotContain(email);
        assertThat(ex.getMessage()).doesNotContain(DemoDataSeeder.CUSTOMER_EMAIL).doesNotContain(email);
    }

    @Test
    void theAppIsSetUpTheSameWay() throws Exception {
        Object setting = new YamlPropertySourceLoader()
                .load("application", new ClassPathResource("application.yml")).stream()
                .map(source -> source.getProperty("spring.datasource.hikari.data-source-properties.logServerErrorDetail"))
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
        assertThat(String.valueOf(setting)).isEqualTo("false");
    }
}
