package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

/**
 * Geocoding off (the default, as in this context): a location looked up while it was on is no
 * longer shown, on the vendor page or on the map (docs/MAPS.md). With it on, the same vendor would
 * be shown; {@link VendorMapIntegrationTest} covers that.
 */
class GeocodingOffIntegrationTest extends StudioTestSupport {

    private static final String ADDRESS = "4 Harbour Road";

    @Test
    void aLocationLookedUpBeforeGeocodingWasTurnedOffIsNotShown() throws Exception {
        NewVendor vendor = newVendor("caterers");
        // Looked up from the current address while geocoding was on, with the exact spot chosen.
        // Far from every area the other map tests use, since this vendor stays in the shared database.
        jdbc().update("""
                update vendor_profiles set city = 'Offpur', address = ?, latitude = -33.123456,
                    longitude = 151.654321, location_precision = 'EXACT', geocode_query_hash = ?,
                    geocoded_at = now() where id = ?""",
                ADDRESS, LocationQuery.hash(ADDRESS, "Offpur"), vendor.id());

        String page = mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value(vendor.slug()))
                .andExpect(jsonPath("$.data.location").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        assertThat(page).doesNotContain("-33.12", "151.65", "Harbour");

        mvc.perform(get("/api/vendors/map").param("bbox", "151,-33.5,152,-32.5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pins", hasSize(0)))
                .andExpect(jsonPath("$.data.truncated").value(false));
    }

    @Test
    void theMapAreaIsStillCheckedWithGeocodingOff() throws Exception {
        mvc.perform(get("/api/vendors/map").param("bbox", "152,-33.5,151,-32.5"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.bbox").isString());
    }
}
