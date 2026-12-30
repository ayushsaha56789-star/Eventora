package com.eventora.vendor;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** The vendor studio: business profile, services and packages, and the calendar (Phase 5). */
class StudioIntegrationTest extends StudioTestSupport {

    @Test
    void savesTheProfileAndRefusesAStaleOne() throws Exception {
        NewVendor vendor = newVendor("caterers");
        String form = getAs("/api/vendors/me/profile", vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.slug").value(vendor.slug()))
                .andExpect(jsonPath("$.data.verificationStatus").value("APPROVED"))
                .andExpect(jsonPath("$.data.primaryCategory.code").value("caterers"))
                .andExpect(jsonPath("$.data.serviceAreas.length()").value(0))
                .andReturn().getResponse().getContentAsString();
        long version = ((Number) JsonPath.read(form, "$.data.version")).longValue();

        // Each field is checked, and every problem is reported at once.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "12345", "http://example.com", "caterers",
                "[\"caterers\",\"unknown-thing\"]", "[]"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.phone").isString())
                .andExpect(jsonPath("$.error.fields.website").isString())
                .andExpect(jsonPath("$.error.fields['categories[1]']").isString());

        // Phone numbers are stored as 10 digits; the base city is not listed again as a service area.
        String saved = putJson("/api/vendors/me/profile", vendor.auth(), profile(version, "+91 98765 43210",
                "https://example.com", "caterers", "[\"caterers\",\"bakers\"]", "[\"Mumbai\",\"  pune \",\"Navi   Mumbai\",\"mumbai\"]"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Profile saved."))
                .andExpect(jsonPath("$.data.phone").value("9876543210"))
                .andExpect(jsonPath("$.data.website").value("https://example.com"))
                .andExpect(jsonPath("$.data.categories[*].code", contains("caterers", "bakers")))
                .andExpect(jsonPath("$.data.serviceAreas", contains("Mumbai", "Navi Mumbai")))
                .andReturn().getResponse().getContentAsString();
        long next = ((Number) JsonPath.read(saved, "$.data.version")).longValue();

        // A save made from an old copy, for example another tab, is refused.
        putJson("/api/vendors/me/profile", vendor.auth(), profile(version, null, null, "caterers", "[\"caterers\"]", "[]"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("CONCURRENT_UPDATE"));

        // The public profile shows the change, never the private phone.
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.tagline").value("Fresh food for every party"))
                .andExpect(jsonPath("$.data.phone").doesNotExist());

        // A category can't be dropped while a service is listed under it.
        addService(vendor.auth(), "Cupcakes", "bakers");
        putJson("/api/vendors/me/profile", vendor.auth(), profile(next, null, null, "caterers", "[\"caterers\"]", "[]"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.categories", containsString("Bakers")));
        putJson("/api/vendors/me/profile", vendor.auth(), profile(next, null, null, "bakers", "[\"bakers\",\"caterers\"]", "[]"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.primaryCategory.code").value("bakers"))
                .andExpect(jsonPath("$.data.phone").doesNotExist());
    }

    @Test
    void theStartingPriceFollowsTheCheapestActivePackage() throws Exception {
        NewVendor vendor = newVendor("photographers");
        long service = addService(vendor.auth(), "Event photos", "photographers");
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.startingPrice").doesNotExist());

        long full = addPackage(vendor.auth(), service, "Full day", 25000);
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.startingPrice").value(25000.0));
        long half = addPackage(vendor.auth(), service, "Half day", 14000);
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.startingPrice").value(14000.0));

        // Pausing the cheaper one hides it from customers and from the starting price.
        putJson("/api/packages/" + half, vendor.auth(), packageJson(service, "Half day", 14000, false))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.active").value(false));
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.startingPrice").value(25000.0));

        // Pausing the service hides all its packages.
        putJson("/api/services/" + service, vendor.auth(), """
                {"title":"Event photos","categoryCode":"photographers","active":false}""")
                .andExpect(status().isOk());
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(jsonPath("$.data.startingPrice").doesNotExist());

        getAs("/api/vendors/me/services", vendor.auth())
                .andExpect(jsonPath("$.data[0].active").value(false))
                .andExpect(jsonPath("$.data[0].packages.length()").value(2));
        deleteAs("/api/packages/" + full, vendor.auth()).andExpect(status().isOk());
        getAs("/api/vendors/me/services", vendor.auth())
                .andExpect(jsonPath("$.data[0].packages.length()").value(1));
    }

    @Test
    void checksServicesAndPackagesAndKeepsWhatBookingsUse() throws Exception {
        NewVendor vendor = newVendor("caterers");
        postJson("/api/services", vendor.auth(), """
                {"title":"Cakes","categoryCode":"photographers","active":true}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.categoryCode").isString());
        long service = addService(vendor.auth(), "Buffet", "caterers");

        postJson("/api/packages", vendor.auth(), """
                {"serviceId":%d,"name":"Buffet","price":500,"priceUnit":"PER_GUEST","minGuests":200,"maxGuests":100,
                 "durationHours":4.25,"active":true}""".formatted(service))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.maxGuests").isString())
                .andExpect(jsonPath("$.error.fields.durationHours").isString());
        postJson("/api/packages", vendor.auth(), """
                {"serviceId":%d,"name":"Buffet","price":0,"priceUnit":"FIXED","active":true}""".formatted(service))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.price").isString());
        postJson("/api/packages", vendor.auth(), """
                {"serviceId":%d,"name":"Buffet","price":500,"priceUnit":"PER_GUEST","minGuests":50,"maxGuests":300,
                 "durationHours":4.5,"inclusions":[" Welcome drink ","Two desserts"],"active":true}""".formatted(service))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.durationHours").value(4.5))
                .andExpect(jsonPath("$.data.inclusions", contains("Welcome drink", "Two desserts")))
                .andExpect(jsonPath("$.data.demo").value(false));
        long pkg = addPackage(vendor.auth(), service, "Snacks", 12000);

        // Another vendor can't see or change them.
        String other = vendor(MARIGOLD_LOGIN);
        putJson("/api/packages/" + pkg, other, packageJson(service, "Mine now", 1, true)).andExpect(status().isNotFound());
        deleteAs("/api/services/" + service, other).andExpect(status().isNotFound());
        postJson("/api/packages", customer(), packageJson(service, "Snacks", 1, true)).andExpect(status().isForbidden());

        // Once a booking refers to a package, it and its service can be paused but not deleted.
        String customer = customer();
        request(customer, createEvent(customer, nextDate(), 40), vendor.slug(), pkg, null, null);
        deleteAs("/api/packages/" + pkg, vendor.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PACKAGE_IN_USE"));
        deleteAs("/api/services/" + service, vendor.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("SERVICE_IN_USE"));
        putJson("/api/packages/" + pkg, vendor.auth(), packageJson(service, "Snacks", 12000, false))
                .andExpect(status().isOk());
    }

    @Test
    void limitsServicesAndPackages() throws Exception {
        NewVendor vendor = newVendor("other");
        long first = addService(vendor.auth(), "Service 1", "other");
        for (int i = 2; i <= OfferingService.MAX_SERVICES; i++) {
            addService(vendor.auth(), "Service " + i, "other");
        }
        postJson("/api/services", vendor.auth(), """
                {"title":"One more","categoryCode":"other","active":true}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("SERVICES_LIMIT"));

        for (int i = 1; i <= OfferingService.MAX_PACKAGES; i++) {
            addPackage(vendor.auth(), first, "Package " + i, 1000 + i);
        }
        postJson("/api/packages", vendor.auth(), packageJson(first, "One more", 999, true))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PACKAGES_LIMIT"));
    }

    @Test
    void blocksAndUnblocksDaysWithAPrivateNote() throws Exception {
        NewVendor vendor = newVendor("decorators");
        LocalDate day = nextDate();

        putJson("/api/vendors/me/calendar/" + today().minusDays(1), vendor.auth(), "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").isString());
        putJson("/api/vendors/me/calendar/" + day, vendor.auth(), "{\"note\":\"Family wedding\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Day blocked."))
                .andExpect(jsonPath("$.data.blocked").value(true))
                .andExpect(jsonPath("$.data.note").value("Family wedding"));
        // Safe to repeat: the note changes, the day stays blocked once.
        putJson("/api/vendors/me/calendar/" + day, vendor.auth(), "{\"note\":\"  Travelling  \"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.note").value("Travelling"));

        String range = "?from=" + day.minusDays(1) + "&to=" + day.plusDays(1);
        getAs("/api/vendors/me/calendar" + range, vendor.auth())
                .andExpect(jsonPath("$.data.days.length()").value(1))
                .andExpect(jsonPath("$.data.days[0].date").value(day.toString()))
                .andExpect(jsonPath("$.data.days[0].note").value("Travelling"));
        // The public calendar shows the day as busy but not why.
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/availability" + range))
                .andExpect(jsonPath("$.data.days[0].blocked").value(true))
                .andExpect(jsonPath("$.data.days[0].note").doesNotExist());

        deleteAs("/api/vendors/me/calendar/" + day, vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Day unblocked."));
        deleteAs("/api/vendors/me/calendar/" + day, vendor.auth()).andExpect(status().isOk());
        getAs("/api/vendors/me/calendar" + range, vendor.auth())
                .andExpect(jsonPath("$.data.days.length()").value(0));

        getAs("/api/vendors/me/calendar", customer()).andExpect(status().isForbidden());
    }

    private static String profile(long version, String phone, String website, String primary, String categories,
                                  String areas) {
        return """
                {"businessName":"Studio Tester Foods","tagline":"Fresh food for every party","city":"Pune",
                 "phone":%s,"website":%s,"yearsInBusiness":6,"primaryCategory":"%s","categories":%s,
                 "serviceAreas":%s,"version":%d}
                """.formatted(quoted(phone), quoted(website), primary, categories, areas, version);
    }

    private static String quoted(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }
}
