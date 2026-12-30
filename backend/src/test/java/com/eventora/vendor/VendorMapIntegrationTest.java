package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.geocoding.GeocodingOn;
import com.eventora.support.IntegrationTest;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * B5: vendor locations on the vendor page and {@code GET /api/vendors/map}, with geocoding on (with it
 * off nothing is shown: {@link GeocodingOffIntegrationTest}). Each test adds its own vendors far from
 * the demo ones and rolls them back afterwards.
 */
@GeocodingOn
@Transactional
class VendorMapIntegrationTest extends IntegrationTest {

    @Autowired
    DataSource dataSource;

    JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
    }

    /** An approved vendor in {@code city} at the given point, looked up from {@code address} (or not). */
    private String vendor(String name, String category, String city, String address, String lat, String lng,
                          LocationPrecision precision, String lookedUpAddress, String status) {
        String token = UUID.randomUUID().toString().substring(0, 8);
        Long userId = jdbc.queryForObject("""
                insert into users (email, password_hash, full_name, role) values (?, 'not-a-login', 'Map Test', 'VENDOR')
                returning id""", Long.class, "map-" + token + "@example.test");
        String slug = "map-test-" + token;
        Long vendorId = jdbc.queryForObject("""
                insert into vendor_profiles (user_id, primary_category_id, business_name, slug, city, address,
                    latitude, longitude, location_precision, geocode_query_hash, geocoded_at, verification_status)
                values (?, (select id from vendor_categories where code = ?), ?, ?, ?, ?,
                    cast(? as numeric), cast(? as numeric), ?, ?, case when ? then now() end, ?)
                returning id""", Long.class,
                userId, category, name, slug, city, address, lat, lng, precision.name(),
                lookedUpAddress == null ? null : LocationQuery.hash(lookedUpAddress, city),
                lookedUpAddress != null, status);
        jdbc.update("""
                insert into vendor_profile_categories (vendor_profile_id, vendor_category_id)
                select ?, id from vendor_categories where code = ?""", vendorId, category);
        return slug;
    }

    private String located(String name, String lat, String lng, LocationPrecision precision) {
        return vendor(name, "caterers", "Testpur", "7 Lake Road", lat, lng, precision, "7 Lake Road", "APPROVED");
    }

    @Test
    void anAreaLocationIsRoundedOnTheVendorPageAndTheMap() throws Exception {
        String slug = located("Rounded Caterers", "30.123456", "70.987654", LocationPrecision.AREA);

        String page = mvc.perform(get("/api/vendors/" + slug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.location.latitude").value(30.12))
                .andExpect(jsonPath("$.data.location.longitude").value(70.99))
                .andExpect(jsonPath("$.data.location.precision").value("AREA"))
                .andReturn().getResponse().getContentAsString();
        assertThat(page).doesNotContain("30.123456", "30.1234", "70.987654", "70.9876", "7 Lake Road");

        String map = mvc.perform(get("/api/vendors/map").param("bbox", "70.5,29.9,71.5,30.5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pins", hasSize(1)))
                .andExpect(jsonPath("$.data.pins[0].slug").value(slug))
                .andExpect(jsonPath("$.data.pins[0].businessName").value("Rounded Caterers"))
                .andExpect(jsonPath("$.data.pins[0].primaryCategory.code").value("caterers"))
                .andExpect(jsonPath("$.data.pins[0].city").value("Testpur"))
                .andExpect(jsonPath("$.data.pins[0].location.latitude").value(30.12))
                .andExpect(jsonPath("$.data.pins[0].location.longitude").value(70.99))
                .andExpect(jsonPath("$.data.pins[0].location.precision").value("AREA"))
                .andExpect(jsonPath("$.data.pins[0].demo").value(false))
                .andExpect(jsonPath("$.data.truncated").value(false))
                .andReturn().getResponse().getContentAsString();
        assertThat(map).doesNotContain("30.1234", "70.9876", "7 Lake Road");
    }

    @Test
    void aSmallAreaCannotFindTheStoredPointOfAnAreaLocation() throws Exception {
        located("Hidden Kitchen", "30.123456", "70.987654", LocationPrecision.AREA);

        // Tightly around the stored point, but not around the rounded one (30.12, 70.99): nothing.
        mvc.perform(get("/api/vendors/map").param("bbox", "70.9876,30.1234,70.9877,30.1235"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pins", hasSize(0)));
        // Around the rounded point, it is there.
        mvc.perform(get("/api/vendors/map").param("bbox", "70.989,30.119,70.991,30.121"))
                .andExpect(jsonPath("$.data.pins", hasSize(1)));
    }

    @Test
    void anExactLocationIsTheStoredPoint() throws Exception {
        String slug = located("Exact Hall", "30.223456", "70.887654", LocationPrecision.EXACT);

        mvc.perform(get("/api/vendors/" + slug))
                .andExpect(jsonPath("$.data.location.latitude").value(30.223456))
                .andExpect(jsonPath("$.data.location.longitude").value(70.887654))
                .andExpect(jsonPath("$.data.location.precision").value("EXACT"));
        mvc.perform(get("/api/vendors/map").param("bbox", "70.8876,30.2234,70.8877,30.2235"))
                .andExpect(jsonPath("$.data.pins", hasSize(1)))
                .andExpect(jsonPath("$.data.pins[0].location.precision").value("EXACT"));
    }

    @Test
    void noLocationIsShownForAnAddressNotLookedUpYet() throws Exception {
        // Looked up for an old address; the vendor has moved since.
        String moved = vendor("Moved Caterers", "caterers", "Testpur", "9 New Street", "30.123456", "70.987654",
                LocationPrecision.EXACT, "7 Lake Road", "APPROVED");
        // Never looked up (geocoding off).
        String never = vendor("New Caterers", "caterers", "Testpur", "3 Hill Road", null, null,
                LocationPrecision.AREA, null, "APPROVED");

        mvc.perform(get("/api/vendors/" + moved))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.location").doesNotExist());
        mvc.perform(get("/api/vendors/" + never))
                .andExpect(jsonPath("$.data.location").doesNotExist());
        mvc.perform(get("/api/vendors/map").param("bbox", "70.5,29.9,71.5,30.5"))
                .andExpect(jsonPath("$.data.pins", hasSize(0)));
    }

    @Test
    void demoVendorsHaveNoLocation() throws Exception {
        mvc.perform(get("/api/vendors/saffron-table-catering-mumbai"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.location").doesNotExist());
        // All of Mumbai: the demo vendors there have no address, so no pins.
        mvc.perform(get("/api/vendors/map").param("bbox", "72.7,18.8,73.2,19.3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pins", hasSize(0)))
                .andExpect(jsonPath("$.data.truncated").value(false));
    }

    @Test
    void onlyApprovedVendorsMatchingTheFiltersArePinned() throws Exception {
        String caterer = located("Lake Caterers", "30.11", "70.91", LocationPrecision.AREA);
        String photographer = vendor("Lake Photos", "photographers", "Testpur", "7 Lake Road", "30.12", "70.92",
                LocationPrecision.AREA, "7 Lake Road", "APPROVED");
        vendor("Pending Caterers", "caterers", "Testpur", "7 Lake Road", "30.13", "70.93",
                LocationPrecision.AREA, "7 Lake Road", "PENDING");
        vendor("Suspended Caterers", "caterers", "Testpur", "7 Lake Road", "30.14", "70.94",
                LocationPrecision.AREA, "7 Lake Road", "SUSPENDED");

        mvc.perform(get("/api/vendors/map").param("bbox", "70.5,29.9,71.5,30.5"))
                .andExpect(jsonPath("$.data.pins", hasSize(2)));
        mvc.perform(get("/api/vendors/map").param("bbox", "70.5,29.9,71.5,30.5").param("category", "photographers"))
                .andExpect(jsonPath("$.data.pins", hasSize(1)))
                .andExpect(jsonPath("$.data.pins[0].slug").value(photographer));
        mvc.perform(get("/api/vendors/map").param("bbox", "70.5,29.9,71.5,30.5").param("q", "caterers"))
                .andExpect(jsonPath("$.data.pins", hasSize(1)))
                .andExpect(jsonPath("$.data.pins[0].slug").value(caterer));
        mvc.perform(get("/api/vendors/map").param("bbox", "70.5,29.9,71.5,30.5").param("city", "Elsewhere"))
                .andExpect(jsonPath("$.data.pins", hasSize(0)));
    }

    @Test
    void atMostTwoHundredPinsAndItSaysThereWereMore() throws Exception {
        String run = UUID.randomUUID().toString().substring(0, 8);
        String hash = LocationQuery.hash("7 Lake Road", "Testpur");
        jdbc.update("""
                insert into users (email, password_hash, full_name, role)
                select 'map-many-' || ? || '-' || g || '@example.test', 'not-a-login', 'Map Test', 'VENDOR'
                from generate_series(1, 201) g""", run);
        jdbc.update("""
                insert into vendor_profiles (user_id, primary_category_id, business_name, slug, city, address,
                    latitude, longitude, geocode_query_hash, geocoded_at, verification_status)
                select u.id, (select id from vendor_categories where code = 'caterers'), 'Many Caterers ' || u.id,
                    'map-many-' || ? || '-' || u.id, 'Testpur', '7 Lake Road', 31.5, 71.5, ?, now(), 'APPROVED'
                from users u where u.email like 'map-many-' || ? || '-%'""", run, hash, run);

        mvc.perform(get("/api/vendors/map").param("bbox", "71,31,72,32"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pins", hasSize(200)))
                .andExpect(jsonPath("$.data.truncated").value(true));
    }

    @Test
    void theMapAreaIsChecked() throws Exception {
        mvc.perform(get("/api/vendors/map"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.bbox").isString());
        for (String bbox : new String[] {"70,30,71", "70,30,x,31", "71,30,70,31", "70,30,76,31", "70,-91,71,31",
                "1e-9999,30,71,31"}) {
            mvc.perform(get("/api/vendors/map").param("bbox", bbox))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                    .andExpect(jsonPath("$.error.fields.bbox").isString());
        }
        mvc.perform(get("/api/vendors/map").param("bbox", "70,30,76,31"))
                .andExpect(jsonPath("$.error.fields.bbox", containsString("5 degrees")));
        // The filters are checked as on the search.
        mvc.perform(get("/api/vendors/map").param("bbox", "70,30,71,31").param("rating", "9"))
                .andExpect(status().isBadRequest());
    }
}
