package com.eventora.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

class CatalogIntegrationTest extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void listsAllEventCategoriesAndFiltersByGroup() throws Exception {
        mvc.perform(get("/api/categories/events"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(35)))
                .andExpect(jsonPath("$.data[0].code").value("birthday"));
        mvc.perform(get("/api/categories/events").param("group", "WEDDING"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(8)))
                .andExpect(jsonPath("$.data[*].group", everyItem(is("WEDDING"))));
        mvc.perform(get("/api/categories/events").param("group", "SPACE"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void eventCategoryDetailHasSuggestedServices() throws Exception {
        mvc.perform(get("/api/categories/events/birthday"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.category.name").value("Birthday"))
                .andExpect(jsonPath("$.data.budgetSplitIsEstimate").value(true))
                .andExpect(jsonPath("$.data.suggestedServices[0].vendorCategory.code").value("venues"))
                .andExpect(jsonPath("$.data.suggestedServices[0].essential").value(true));
        mvc.perform(get("/api/categories/events/no-such-event"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void listsVendorCategories() throws Exception {
        mvc.perform(get("/api/categories/vendors"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(16)))
                .andExpect(jsonPath("$.data[0].code").value("venues"));
    }

    @Test
    void imageUrlsPointAtLocalFilesNamedAfterTheCode() {
        List<String> badEventImages = jdbc.queryForList("""
                select code from event_categories
                where image_url is not null and image_url <> '/images/events/' || code || '.webp'
                """, String.class);
        List<String> badVendorImages = jdbc.queryForList("""
                select code from vendor_categories
                where image_url is not null and image_url <> '/images/services/' || code || '.webp'
                """, String.class);
        assertThat(badEventImages).isEmpty();
        assertThat(badVendorImages).isEmpty();
        assertThat(jdbc.queryForObject("select image_url from event_categories where code = 'graduation'", String.class))
                .isEqualTo("/images/events/graduation.webp");
        assertThat(jdbc.queryForObject("select count(*) from vendor_categories where image_url is null", Long.class))
                .as("every vendor category has a cover after V4").isZero();
    }

    @Test
    void everyEventTypeHasSuggestionsThatSumToOneHundredPercent() {
        List<String> withoutSuggestions = jdbc.queryForList("""
                select e.code from event_categories e
                where not exists (select 1 from event_category_services s where s.event_category_id = e.id)
                """, String.class);
        List<String> badTotals = jdbc.queryForList("""
                select e.code from event_categories e join event_category_services s on s.event_category_id = e.id
                group by e.code having sum(s.default_budget_percent) <> 100
                """, String.class);
        assertThat(withoutSuggestions).isEmpty();
        assertThat(badTotals).isEmpty();
    }
}
