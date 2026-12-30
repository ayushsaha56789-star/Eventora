package com.eventora.favourite;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.support.IntegrationTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

class FavouriteIntegrationTest extends IntegrationTest {

    private static final String SAFFRON = "saffron-table-catering-mumbai";
    private static final String MARIGOLD = "marigold-moments-decor-pune";

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void customersOnly() throws Exception {
        mvc.perform(get("/api/favourites")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/favourites/" + SAFFRON)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.VENDOR_EMAIL))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(put("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, bearer(loginDemo(DemoDataSeeder.ADMIN_EMAIL))))
                .andExpect(status().isForbidden());
    }

    @Test
    void addAndRemoveAreIdempotentAndTheListIsNewestFirst() throws Exception {
        String auth = bearer(registerCustomer(uniqueEmail("fav")));

        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(0)));

        mvc.perform(put("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value(SAFFRON))
                .andExpect(jsonPath("$.data.favourite").value(true));
        mvc.perform(put("/api/favourites/" + SAFFRON.toUpperCase()).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk());
        mvc.perform(put("/api/favourites/" + MARIGOLD).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk());

        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].vendor.slug", contains(MARIGOLD, SAFFRON)))
                .andExpect(jsonPath("$.data[0].vendor.demo").value(true))
                .andExpect(jsonPath("$.data[0].savedAt").exists());

        mvc.perform(delete("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.favourite").value(false));
        mvc.perform(delete("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk());

        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(jsonPath("$.data[*].vendor.slug", contains(MARIGOLD)));
    }

    @Test
    void favouritesArePrivateToEachCustomer() throws Exception {
        String first = bearer(registerCustomer(uniqueEmail("fav-a")));
        String second = bearer(registerCustomer(uniqueEmail("fav-b")));
        mvc.perform(put("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, first)).andExpect(status().isOk());

        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, second))
                .andExpect(jsonPath("$.data", hasSize(0)));
        mvc.perform(delete("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, second)).andExpect(status().isOk());
        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, first))
                .andExpect(jsonPath("$.data[*].vendor.slug", contains(SAFFRON)));
    }

    @Test
    void onlyApprovedVendorsCanBeSaved() throws Exception {
        String auth = bearer(registerCustomer(uniqueEmail("fav")));
        mvc.perform(put("/api/favourites/petal-path-florals-kolkata").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(put("/api/favourites/no-such-vendor").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isNotFound());
        // Removing answers the same way, so it doesn't show that an unapproved vendor exists.
        mvc.perform(delete("/api/favourites/petal-path-florals-kolkata").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/favourites/no-such-vendor").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isNotFound());
    }

    @Test
    void aVendorSuspendedLaterDropsOutOfTheListButCanStillBeRemoved() throws Exception {
        // A throwaway vendor, so the demo vendors that other tests count are never changed.
        String vendorEmail = uniqueEmail("fav-vendor");
        String vendorBody = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"VENDOR","fullName":"Test Vendor","email":"%s","password":"Passw0rd!",
                         "city":"Nagpur","businessName":"Orbit Test Tents %s","vendorCategory":"furniture"}
                        """.formatted(vendorEmail, java.util.UUID.randomUUID().toString().substring(0, 8))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String vendorToken = JsonPath.read(vendorBody, "$.data.accessToken");
        String slug = JsonPath.read(mvc.perform(get("/api/vendors/me").header(HttpHeaders.AUTHORIZATION, bearer(vendorToken)))
                .andReturn().getResponse().getContentAsString(), "$.data.slug");

        jdbc.update("update vendor_profiles set verification_status = 'APPROVED' where slug = ?", slug);
        String auth = bearer(registerCustomer(uniqueEmail("fav")));
        mvc.perform(put("/api/favourites/" + slug).header(HttpHeaders.AUTHORIZATION, auth)).andExpect(status().isOk());
        jdbc.update("update vendor_profiles set verification_status = 'SUSPENDED' where slug = ?", slug);

        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(jsonPath("$.data", hasSize(0)));
        mvc.perform(delete("/api/favourites/" + slug).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isOk());
        Integer rows = jdbc.queryForObject("""
                select count(*) from favourites f join vendor_profiles v on v.id = f.vendor_profile_id where v.slug = ?
                """, Integer.class, slug);
        org.assertj.core.api.Assertions.assertThat(rows).isZero();
    }

    @Test
    void suspendedCustomersAreRefused() throws Exception {
        String email = uniqueEmail("fav-susp");
        String auth = bearer(registerCustomer(email));
        jdbc.update("update users set status = 'SUSPENDED' where lower(email) = lower(?)", email);
        mvc.perform(get("/api/favourites").header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        mvc.perform(put("/api/favourites/" + SAFFRON).header(HttpHeaders.AUTHORIZATION, auth))
                .andExpect(status().isForbidden());
    }
}
