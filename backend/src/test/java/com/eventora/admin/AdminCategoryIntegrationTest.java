package com.eventora.admin;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Adding, editing and deleting event types and service categories. */
class AdminCategoryIntegrationTest extends AdminTestSupport {

    private static String code() {
        return "test-" + UUID.randomUUID().toString().substring(0, 8);
    }

    private static String eventType(String code, String name, boolean active) {
        return """
                {"code":"%s","groupCode":"PERSONAL","name":"%s","description":"Only for tests","icon":"cake",
                 "trending":false,"sortOrder":900,"active":%s}""".formatted(code, name, active);
    }

    private static String service(String code, String name, boolean active) {
        return """
                {"code":"%s","name":"%s","description":"Only for tests","icon":"sparkles","sortOrder":900,
                 "active":%s}""".formatted(code, name, active);
    }

    @Test
    void anEventTypeInUseCantBeDeletedButCanBeSwitchedOffAndDeletedOnceUnused() throws Exception {
        String admin = admin();
        String code = code();
        long id = id(postJson("/api/admin/categories/events", admin, eventType(code, "Test gathering", true))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Category added."))
                .andExpect(jsonPath("$.data.code").value(code))
                .andExpect(jsonPath("$.data.groupCode").value("PERSONAL"))
                .andExpect(jsonPath("$.data.usage").value(0))
                .andReturn().getResponse().getContentAsString(), "$.data.id");
        mvc.perform(get("/api/categories/events")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].code", hasItem(code)));

        // A customer plans an event of this type, so it's in use.
        String customer = customer();
        long event = id(postJson("/api/events", customer, """
                {"title":"Test gathering","eventType":"%s","eventDate":"%s","startTime":"17:00","endTime":"20:00",
                 "city":"Pune","guestCount":20}""".formatted(code, nextDate()))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(), "$.data.id");
        getAs("/api/admin/categories/events", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.id == " + id + ")].usage").value(hasItem(1)));
        deleteAs("/api/admin/categories/events/" + id, admin)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CATEGORY_IN_USE"));

        // Editing: the code stays; switching it off hides it from the public list.
        putJson("/api/admin/categories/events/" + id, admin, eventType(code() , "Renamed", true))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.code", notNullValue()));
        putJson("/api/admin/categories/events/" + id, admin, eventType(code, "Test gathering (old)", false))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Category saved."))
                .andExpect(jsonPath("$.data.name").value("Test gathering (old)"))
                .andExpect(jsonPath("$.data.active").value(false))
                .andExpect(jsonPath("$.data.usage").value(1));
        mvc.perform(get("/api/categories/events")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].code", not(hasItem(code))));

        getAs("/api/admin/activity-logs?targetType=CATEGORY&size=50", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].action",
                        org.hamcrest.Matchers.contains("CATEGORY_UPDATED", "CATEGORY_CREATED")))
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + " && @.action == 'CATEGORY_UPDATED')]"
                        + ".details.changes[*]", org.hamcrest.Matchers.containsInAnyOrder("name", "active")));

        // Once the event is gone the type is unused and can be deleted (other suites check the
        // catalogue's own event types, so the test leaves none behind).
        deleteAs("/api/events/" + event, customer).andExpect(status().isOk());
        deleteAs("/api/admin/categories/events/" + id, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Category deleted."));
        getAs("/api/admin/categories/events", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].code", not(hasItem(code))));
    }

    @Test
    void codesAreUniqueAndChecked() throws Exception {
        String admin = admin();
        postJson("/api/admin/categories/events", admin, eventType("birthday", "Another birthday", false))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CATEGORY_CODE_TAKEN"));
        postJson("/api/admin/categories/vendors", admin, service("photographers", "More photographers", false))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CATEGORY_CODE_TAKEN"));
        postJson("/api/admin/categories/events", admin, eventType("Not A Code", "Bad", false))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.code", notNullValue()));
        postJson("/api/admin/categories/vendors", admin, "{\"code\":\"" + code() + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name", notNullValue()))
                .andExpect(jsonPath("$.error.fields.icon", notNullValue()))
                .andExpect(jsonPath("$.error.fields.sortOrder", notNullValue()));
        putJson("/api/admin/categories/vendors/999999999", admin, service(code(), "Nobody", false))
                .andExpect(status().isNotFound());
    }

    @Test
    void anUnusedServiceCategoryCanBeDeletedAndAUsedOneCant() throws Exception {
        String admin = admin();
        String code = code();
        long id = id(postJson("/api/admin/categories/vendors", admin, service(code, "Test service", false))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.usage").value(0))
                .andReturn().getResponse().getContentAsString(), "$.data.id");
        // Saving it unchanged isn't logged.
        putJson("/api/admin/categories/vendors/" + id, admin, service(code, "Test service", false))
                .andExpect(status().isOk());
        deleteAs("/api/admin/categories/vendors/" + id, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Category deleted."));
        getAs("/api/admin/categories/vendors", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[*].code", not(hasItem(code))));
        deleteAs("/api/admin/categories/vendors/" + id, admin).andExpect(status().isNotFound());
        getAs("/api/admin/activity-logs?targetType=CATEGORY&size=50", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.targetId == " + id + ")].action",
                        org.hamcrest.Matchers.contains("CATEGORY_DELETED", "CATEGORY_CREATED")));

        long photographers = jdbcTemplate.queryForObject("SELECT id FROM vendor_categories WHERE code = 'photographers'",
                Long.class);
        long offering = jdbcTemplate.queryForObject("""
                SELECT count(DISTINCT vendor_id) FROM (
                    SELECT id AS vendor_id FROM vendor_profiles WHERE primary_category_id = ?
                    UNION SELECT vendor_profile_id FROM vendor_profile_categories WHERE vendor_category_id = ?
                    UNION SELECT vendor_profile_id FROM services WHERE vendor_category_id = ?) v""",
                Long.class, photographers, photographers, photographers);
        getAs("/api/admin/categories/vendors", admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.code == 'photographers')].usage").value(hasItem((int) offering)));
        deleteAs("/api/admin/categories/vendors/" + photographers, admin)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CATEGORY_IN_USE"));
    }
}
