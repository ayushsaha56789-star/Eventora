package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.support.IntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

class PackageCompareIntegrationTest extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    /** Package ids of a vendor, cheapest first, read from its public profile. */
    private List<Integer> packageIds(String slug) throws Exception {
        String body = mvc.perform(get("/api/vendors/" + slug)).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.services[*].packages[*].id");
    }

    private static String csv(Object... ids) {
        return String.join(",", java.util.Arrays.stream(ids).map(String::valueOf).toList());
    }

    @Test
    void comparesPackagesInTheOrderAsked() throws Exception {
        List<Integer> catering = packageIds("saffron-table-catering-mumbai");
        List<Integer> decor = packageIds("marigold-moments-decor-pune");
        assertThat(catering).hasSize(3);

        mvc.perform(get("/api/packages/compare").param("ids", csv(decor.get(0), catering.get(2), catering.get(0))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(3)))
                .andExpect(jsonPath("$.data[*].name", contains("Birthday Balloon Setup", "Royal Wedding Feast", "Snacks & High Tea")))
                .andExpect(jsonPath("$.data[0].vendor.slug").value("marigold-moments-decor-pune"))
                .andExpect(jsonPath("$.data[0].vendor.demo").value(true))
                .andExpect(jsonPath("$.data[0].category.code").value("decorators"))
                .andExpect(jsonPath("$.data[0].serviceTitle").value("Event decoration"))
                .andExpect(jsonPath("$.data[0].durationHours").value(3.0))
                .andExpect(jsonPath("$.data[1].priceUnit").value("PER_GUEST"))
                .andExpect(jsonPath("$.data[1].inclusions", hasSize(5)))
                .andExpect(jsonPath("$.data[1].demo").value(true));
    }

    @Test
    void duplicatesCountOnce() throws Exception {
        Integer id = packageIds("sugarloom-bakehouse-pune").getFirst();
        mvc.perform(get("/api/packages/compare").param("ids", csv(id, id)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)));
    }

    @Test
    void acceptsAtMostThreePackages() throws Exception {
        List<Integer> ids = packageIds("saffron-table-catering-mumbai");
        Integer extra = packageIds("sugarloom-bakehouse-pune").getFirst();
        mvc.perform(get("/api/packages/compare").param("ids", csv(ids.get(0), ids.get(1), ids.get(2), extra)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.ids").exists());
        mvc.perform(get("/api/packages/compare")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/packages/compare").param("ids", "abc")).andExpect(status().isBadRequest());
    }

    @Test
    void unknownPackagesAndPackagesOfUnapprovedVendorsAreNotFound() throws Exception {
        Long pending = jdbc.queryForObject("""
                select p.id from service_packages p
                  join services s on s.id = p.service_id
                  join vendor_profiles v on v.id = s.vendor_profile_id
                where v.slug = 'petal-path-florals-kolkata'
                """, Long.class);
        Integer approved = packageIds("sugarloom-bakehouse-pune").getFirst();

        mvc.perform(get("/api/packages/compare").param("ids", csv(approved, pending)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(get("/api/packages/compare").param("ids", "999999"))
                .andExpect(status().isNotFound());
    }
}
