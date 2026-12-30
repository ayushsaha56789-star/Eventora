package com.eventora.geocoding;

import com.eventora.config.GeocodingProperties;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

/** The {@link Geocoder}: Nominatim, or a self-hosted copy at {@code eventora.geocoding.url}. */
@Slf4j
@Configuration(proxyBeanMethods = false)
class GeocodingConfig {

    /** The public Nominatim server, whose usage policy asks every installation to identify itself. */
    static final String PUBLIC_NOMINATIM_HOST = "nominatim.openstreetmap.org";

    @Bean
    Geocoder geocoder(GeocodingProperties properties, JsonMapper jsonMapper) {
        if (sendsTheGenericUserAgentToPublicNominatim(properties)) {
            log.warn("Geocoding is on and sends public Nominatim the generic User-Agent \"{}\", the same as every "
                    + "other Eventora installation. Nominatim's usage policy asks each application to identify "
                    + "itself: set EVENTORA_GEOCODING_USER_AGENT to this site's name and a way to reach whoever "
                    + "runs it, such as its web address.", GeocodingProperties.DEFAULT_USER_AGENT);
        }
        return new NominatimGeocoder(properties, jsonMapper);
    }

    /**
     * Geocoding is on, it goes to the public Nominatim server, and no User-Agent of this installation's
     * own was set (a blank one becomes {@link GeocodingProperties#DEFAULT_USER_AGENT}).
     */
    static boolean sendsTheGenericUserAgentToPublicNominatim(GeocodingProperties properties) {
        String host = properties.url().getHost();
        return properties.enabled()
                && host != null
                && PUBLIC_NOMINATIM_HOST.equals(host.toLowerCase(Locale.ROOT))
                && GeocodingProperties.DEFAULT_USER_AGENT.equals(properties.userAgent());
    }
}
