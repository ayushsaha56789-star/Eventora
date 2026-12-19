package com.eventora.vendor;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import org.junit.jupiter.api.Test;

class VendorDetailIntegrationTest extends IntegrationTest {

    @Test
    void showsAnApprovedVendorWithActivePackagesCheapestFirst() throws Exception {
        mvc.perform(get("/api/vendors/saffron-table-catering-mumbai"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.businessName").value("Saffron Table Catering"))
                .andExpect(jsonPath("$.data.city").value("Mumbai"))
                .andExpect(jsonPath("$.data.serviceAreas", contains("Mumbai", "Navi Mumbai", "Thane")))
                .andExpect(jsonPath("$.data.primaryCategory.code").value("caterers"))
                .andExpect(jsonPath("$.data.services", hasSize(1)))
                .andExpect(jsonPath("$.data.services[0].category.code").value("caterers"))
                .andExpect(jsonPath("$.data.services[0].packages[*].name",
                        contains("Snacks & High Tea", "Classic Veg Buffet", "Royal Wedding Feast")))
                .andExpect(jsonPath("$.data.services[0].packages[0].priceUnit").value("PER_GUEST"))
                .andExpect(jsonPath("$.data.services[0].packages[0].minGuests").value(30))
                .andExpect(jsonPath("$.data.services[0].packages[0].maxGuests").value(300))
                .andExpect(jsonPath("$.data.services[0].packages[0].inclusions", hasSize(3)))
                .andExpect(jsonPath("$.data.services[0].packages[0].demo").value(true))
                .andExpect(jsonPath("$.data.startingPrice").value(250.00))
                .andExpect(jsonPath("$.data.demo").value(true));
    }

    @Test
    void keepsContactDetailsPrivateAndInventsNoRatings() throws Exception {
        mvc.perform(get("/api/vendors/marigold-moments-decor-pune"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").doesNotExist())
                .andExpect(jsonPath("$.data.phone").doesNotExist())
                .andExpect(jsonPath("$.data.address").doesNotExist())
                .andExpect(jsonPath("$.data.ratingAvg").doesNotExist())
                .andExpect(jsonPath("$.data.reviewCount").value(0))
                .andExpect(jsonPath("$.data.description").value(org.hamcrest.Matchers.startsWith("Fictional demo vendor")));
    }

    @Test
    void listsEveryServiceAndCategory() throws Exception {
        mvc.perform(get("/api/vendors/lumen-lane-studios-bengaluru"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.services[*].title", contains("Photography", "Event films")))
                .andExpect(jsonPath("$.data.categories[*].code", contains("photographers", "videographers")));
    }

    @Test
    void slugIgnoresCase() throws Exception {
        mvc.perform(get("/api/vendors/Saffron-Table-Catering-MUMBAI"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value("saffron-table-catering-mumbai"));
    }

    @Test
    void pendingAndUnknownVendorsAreNotFound() throws Exception {
        mvc.perform(get("/api/vendors/petal-path-florals-kolkata"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(get("/api/vendors/no-such-vendor"))
                .andExpect(status().isNotFound());
    }

    @Test
    void theOwnProfilePathIsNotTreatedAsASlug() throws Exception {
        mvc.perform(get("/api/vendors/me")).andExpect(status().isUnauthorized());
    }
}
