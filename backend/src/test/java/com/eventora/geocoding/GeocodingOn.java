package com.eventora.geocoding;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Inherited;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.test.context.TestPropertySource;

/**
 * Runs an integration test with geocoding on, so the vendor locations it stores are shown (with it
 * off, none is). Nothing is looked up: the queue's first run is an hour away and the address is a
 * closed local port, so no test reaches Nominatim. The classes with it share one application context
 * and the one embedded database.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Inherited
@TestPropertySource(properties = {
        "eventora.geocoding.enabled=true",
        "eventora.geocoding.url=http://127.0.0.1:9/search",
        "eventora.geocoding.user-agent=Eventora-tests/1.0 (integration tests, no requests)",
        "eventora.geocoding.tick=PT1H"})
public @interface GeocodingOn {
}
