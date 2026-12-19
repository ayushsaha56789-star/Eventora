package com.eventora;

import org.springframework.boot.SpringApplication;

/**
 * Runs the backend against a throwaway embedded PostgreSQL, with no database setup at all:
 * {@code ./mvnw spring-boot:test-run}. Data is lost when it stops.
 */
public class TestEventoraBackendApplication {

    public static void main(String[] args) {
        SpringApplication.from(EventoraBackendApplication::main).with(EmbeddedPostgresConfiguration.class).run(args);
    }
}
