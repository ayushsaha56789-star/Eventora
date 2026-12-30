package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.geocoding.GeocodingOn;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The vendor chooses on the studio profile how the point looked up from their address is shown:
 * a rough area (the default) or the exact spot (docs/MAPS.md). Geocoding is on here, or nothing
 * would be shown.
 */
@GeocodingOn
class StudioLocationPrecisionIntegrationTest extends StudioTestSupport {

    private static final String ADDRESS = "12 Lake View Road, Koregaon Park";

    @Test
    void theVendorChoosesBetweenARoughAreaAndTheExactSpot() throws Exception {
        NewVendor vendor = newVendor("caterers");
        // As if the address had been looked up already (no lookup runs in tests).
        jdbc().update("""
                update vendor_profiles set address = ?, latitude = 18.536789, longitude = 73.893456,
                    geocode_query_hash = ?, geocoded_at = now() where id = ?""",
                ADDRESS, LocationQuery.hash(ADDRESS, "Pune"), vendor.id());

        long version = version(getAs("/api/vendors/me/profile", vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.locationPrecision").value("AREA")));
        String page = publicPage(vendor)
                .andExpect(jsonPath("$.data.location.latitude").value(18.54))
                .andExpect(jsonPath("$.data.location.precision").value("AREA"))
                .andReturn().getResponse().getContentAsString();
        assertThat(page).doesNotContain("18.536789", "73.893456", "Lake View");

        // Not one of the two choices: nothing is saved, and the field says why.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "\"STREET\""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.locationPrecision").isString());

        // The exact spot: the public page shows the point as looked up, still never the address.
        version = version(putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "\"EXACT\""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.locationPrecision").value("EXACT")));
        page = publicPage(vendor)
                .andExpect(jsonPath("$.data.location.latitude").value(18.536789))
                .andExpect(jsonPath("$.data.location.longitude").value(73.893456))
                .andExpect(jsonPath("$.data.location.precision").value("EXACT"))
                .andReturn().getResponse().getContentAsString();
        assertThat(page).doesNotContain("Lake View");

        // Left out or null, the choice stays (a form that doesn't know the field can't reset it).
        version = version(putJson("/api/vendors/me/profile", vendor.auth(), profile(version, null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.locationPrecision").value("EXACT")));
        version = version(putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "null"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.locationPrecision").value("EXACT")));

        // Back to a rough area, in any case.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "\"area\""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.locationPrecision").value("AREA"));
        publicPage(vendor)
                .andExpect(jsonPath("$.data.location.latitude").value(18.54))
                .andExpect(jsonPath("$.data.location.longitude").value(73.89))
                .andExpect(jsonPath("$.data.location.precision").value("AREA"));
    }

    @Test
    void theChoiceAloneShowsNothingWithoutALookedUpAddress() throws Exception {
        NewVendor vendor = newVendor("caterers");
        long version = version(getAs("/api/vendors/me/profile", vendor.auth()));

        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "\"EXACT\""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.locationPrecision").value("EXACT"));
        publicPage(vendor).andExpect(jsonPath("$.data.location").doesNotExist());
    }

    private ResultActions publicPage(NewVendor vendor) throws Exception {
        return mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(status().isOk());
    }

    private static long version(ResultActions result) throws Exception {
        return ((Number) JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.data.version"))
                .longValue();
    }

    /** The same profile each time; {@code precision} is raw JSON ({@code "\"EXACT\""}, {@code "null"}) or left out. */
    private static String profile(long version, String precision) {
        return """
                {"businessName":"Precision Test Foods","city":"Pune","address":"%s","primaryCategory":"caterers",
                 "categories":["caterers"],"serviceAreas":[],"version":%d%s}
                """.formatted(ADDRESS, version, precision == null ? "" : ",\"locationPrecision\":" + precision);
    }
}
