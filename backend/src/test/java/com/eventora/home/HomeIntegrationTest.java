package com.eventora.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class HomeIntegrationTest extends IntegrationTest {

    @Test
    void homeFeedComesFromTheDatabase() throws Exception {
        String body = mvc.perform(get("/api/home"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        assertThat((Integer) JsonPath.read(body, "$.data.stats.approvedVendors")).isEqualTo(11);
        assertThat((Integer) JsonPath.read(body, "$.data.stats.cities")).isEqualTo(12);
        assertThat((Integer) JsonPath.read(body, "$.data.stats.eventCategories")).isEqualTo(35);
        assertThat((Integer) JsonPath.read(body, "$.data.stats.vendorCategories")).isEqualTo(16);
        assertThat((Integer) JsonPath.read(body, "$.data.stats.packages")).isEqualTo(26);
        assertThat((Boolean) JsonPath.read(body, "$.data.demoDataPresent")).isTrue();

        List<Object> events = JsonPath.read(body, "$.data.eventCategories");
        List<Object> trending = JsonPath.read(body, "$.data.trendingEvents[*].code");
        assertThat(events).hasSize(35);
        assertThat(trending).containsExactly("birthday", "baby-shower", "wedding", "mehendi", "sangeet", "freshers",
                "navratri", "office-party");

        List<String> featured = JsonPath.read(body, "$.data.featuredVendors[*].slug");
        List<Boolean> featuredDemo = JsonPath.read(body, "$.data.featuredVendors[*].demo");
        List<Object> featuredRatings = JsonPath.read(body, "$.data.featuredVendors[*].ratingAvg");
        assertThat(featured).hasSize(7).doesNotContain("petal-path-florals-kolkata");
        assertThat(featuredDemo).containsOnly(true);
        assertThat(featuredRatings).as("no invented ratings").containsOnlyNulls();

        List<Number> prices = JsonPath.read(body, "$.data.budgetPackages[*].price");
        List<String> units = JsonPath.read(body, "$.data.budgetPackages[*].priceUnit");
        assertThat(prices).hasSize(8);
        assertThat(units).containsOnly("FIXED");
        List<BigDecimal> asDecimals = prices.stream().map(n -> new BigDecimal(n.toString())).toList();
        assertThat(asDecimals).isSortedAccordingTo(BigDecimal::compareTo);
        assertThat(asDecimals.getFirst()).isEqualByComparingTo("2500");
    }
}
