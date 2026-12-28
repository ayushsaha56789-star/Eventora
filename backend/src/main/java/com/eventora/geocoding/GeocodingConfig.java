package com.eventora.geocoding;

import com.eventora.config.GeocodingProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

/** The {@link Geocoder}: Nominatim, or a self-hosted copy at {@code eventora.geocoding.url}. */
@Configuration(proxyBeanMethods = false)
class GeocodingConfig {

    @Bean
    Geocoder geocoder(GeocodingProperties properties, JsonMapper jsonMapper) {
        return new NominatimGeocoder(properties, jsonMapper);
    }
}
