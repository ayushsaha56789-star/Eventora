package com.eventora;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/** Entry point of the Eventora REST API. */
@SpringBootApplication
@ConfigurationPropertiesScan
public class EventoraBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(EventoraBackendApplication.class, args);
    }
}
