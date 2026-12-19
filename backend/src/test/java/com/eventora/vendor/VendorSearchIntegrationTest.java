package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;

class VendorSearchIntegrationTest extends IntegrationTest {

    private List<String> names(String... params) throws Exception {
        var request = get("/api/vendors").param("size", "48");
        for (int i = 0; i < params.length; i += 2) {
            request = request.param(params[i], params[i + 1]);
        }
        String body = mvc.perform(request).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.items[*].businessName");
    }

    @Test
    void listsApprovedVendorsFeaturedFirstAndPaginates() throws Exception {
        List<String> all = names();
        assertThat(all).hasSize(11).doesNotContain("Petal Path Florals");
        assertThat(all.subList(0, 7)).containsExactly("Beat Bazaar DJs", "Blush & Brush Studio", "Lumen Lane Studios",
                "Marigold Moments Decor", "Northstar Event Planners", "Saffron Table Catering", "The Banyan Courtyard");

        mvc.perform(get("/api/vendors").param("size", "5").param("page", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(11))
                .andExpect(jsonPath("$.data.totalPages").value(3))
                .andExpect(jsonPath("$.data.page").value(2))
                .andExpect(jsonPath("$.data.items.length()").value(1));
    }

    @Test
    void filtersByCategoryIncludingSecondaryCategories() throws Exception {
        assertThat(names("category", "caterers")).containsExactly("Saffron Table Catering");
        assertThat(names("category", "VIDEOGRAPHERS")).containsExactlyInAnyOrder("Lumen Lane Studios", "Reel Story Films");
        assertThat(names("category", "sound-lighting")).containsExactlyInAnyOrder("Beat Bazaar DJs", "Glow Grid Sound & Light");
        assertThat(names("category", "unknown-category")).isEmpty();
    }

    @Test
    void filtersByCityOrServiceArea() throws Exception {
        assertThat(names("city", "thane")).containsExactly("Saffron Table Catering");
        assertThat(names("city", "Mumbai")).containsExactlyInAnyOrder("Marigold Moments Decor", "Saffron Table Catering",
                "Reel Story Films");
        assertThat(names("city", "Kolkata")).isEmpty();
    }

    @Test
    void filtersByEventTypeUsingSuggestedServices() throws Exception {
        List<String> birthday = names("eventType", "birthday");
        assertThat(birthday).contains("Sugarloom Bakehouse", "The Banyan Courtyard").doesNotContain("Inkwell Invites");
        List<String> wedding = names("eventType", "wedding");
        assertThat(wedding).contains("Inkwell Invites", "Beat Bazaar DJs").doesNotContain("Glow Grid Sound & Light");
    }

    @Test
    void searchesText() throws Exception {
        assertThat(names("q", "studio")).containsExactlyInAnyOrder("Blush & Brush Studio", "Lumen Lane Studios");
        assertThat(names("q", "catering")).contains("Saffron Table Catering");
        assertThat(names("q", "100%_")).isEmpty();
        assertThat(names("q", "petal")).isEmpty();
        assertThat(names("q", "decor", "city", "pune")).containsExactly("Marigold Moments Decor");
    }

    @Test
    void vendorCardsAreMarkedDemoAndHaveNoInventedRatings() throws Exception {
        mvc.perform(get("/api/vendors").param("category", "bakers"))
                .andExpect(jsonPath("$.data.items[0].demo").value(true))
                .andExpect(jsonPath("$.data.items[0].ratingAvg").doesNotExist())
                .andExpect(jsonPath("$.data.items[0].reviewCount").value(0))
                .andExpect(jsonPath("$.data.items[0].startingPrice").value(3200.00))
                .andExpect(jsonPath("$.data.items[0].startingPriceUnit").value("FIXED"));
    }

    @Test
    void validatesPaging() throws Exception {
        mvc.perform(get("/api/vendors").param("size", "49"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/vendors").param("page", "-1"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/vendors").param("page", "abc"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void filtersByPackagePriceAsListedWithoutAGuestCount() throws Exception {
        // Listed prices up to 3,000: per-guest catering (250-950), the DJ's extra hour (3,000), digital invites (2,500).
        assertThat(names("maxPrice", "3000")).containsExactlyInAnyOrder(
                "Saffron Table Catering", "Beat Bazaar DJs", "Inkwell Invites");
        assertThat(names("minPrice", "100000")).containsExactly("Marigold Moments Decor");
        assertThat(names("minPrice", "50000", "maxPrice", "70000")).containsExactlyInAnyOrder(
                "Lumen Lane Studios", "Northstar Event Planners");
    }

    @Test
    void perGuestPricesAreMultipliedByTheGuestCount() throws Exception {
        // 100 guests: the cheapest buffet is 250 x 100 = 25,000, so catering no longer fits under 3,000.
        assertThat(names("maxPrice", "3000", "guests", "100")).containsExactlyInAnyOrder(
                "Beat Bazaar DJs", "Inkwell Invites");
        // Classic Veg Buffet: 450 x 100 = 45,000, and 50-500 guests allows 100.
        assertThat(names("category", "caterers", "guests", "100", "minPrice", "40000", "maxPrice", "50000"))
                .containsExactly("Saffron Table Catering");
    }

    @Test
    void priceAndGuestLimitsMustFitTheSamePackage() throws Exception {
        // For 40 guests only "Snacks & High Tea" (30-300 guests) fits, at 250 x 40 = 10,000.
        assertThat(names("category", "caterers", "guests", "40", "maxPrice", "50000")).containsExactly("Saffron Table Catering");
        assertThat(names("category", "caterers", "guests", "40", "minPrice", "15000")).isEmpty();
    }

    @Test
    void filtersByGuestCapacity() throws Exception {
        // Every Marigold and Northstar package has a maximum below 600 guests. Packages without limits fit any count.
        List<String> bigParty = names("guests", "600");
        assertThat(bigParty).hasSize(9)
                .doesNotContain("Marigold Moments Decor", "Northstar Event Planners")
                .contains("The Banyan Courtyard", "Saffron Table Catering", "Lumen Lane Studios");
    }

    @Test
    void ratingFilterNeverMatchesVendorsWithoutReviews() throws Exception {
        assertThat(names("rating", "1")).isEmpty();
        assertThat(names("rating", "0")).hasSize(11);
    }

    @Test
    void sortsByStartingPriceRatingAndNewest() throws Exception {
        assertThat(names("sort", "price_asc").subList(0, 4)).containsExactly(
                "Saffron Table Catering", "Inkwell Invites", "Beat Bazaar DJs", "Sugarloom Bakehouse");
        List<String> priceDesc = names("sort", "PRICE-DESC");
        assertThat(priceDesc.subList(0, 2)).containsExactly("The Banyan Courtyard", "Reel Story Films");
        // No vendor has reviews yet, so the rating sort falls back to the business name.
        assertThat(names("sort", "rating").getFirst()).isEqualTo("Beat Bazaar DJs");
        assertThat(names("sort", "newest")).hasSize(11);
    }

    @Test
    void validatesTheNewFilters() throws Exception {
        mvc.perform(get("/api/vendors").param("minPrice", "5000").param("maxPrice", "1000"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.minPrice").exists());
        mvc.perform(get("/api/vendors").param("sort", "cheapest"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.sort").exists());
        mvc.perform(get("/api/vendors").param("rating", "6")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/vendors").param("guests", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/vendors").param("minPrice", "-1")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/vendors").param("maxPrice", "lots")).andExpect(status().isBadRequest());
    }
}
