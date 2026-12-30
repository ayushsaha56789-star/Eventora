package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * A vendor whose account is suspended is hidden like an unlisted one (B7 security review): the
 * profile stays approved, but no customer can find it, compare it or book it until the account is
 * active again.
 */
class SuspendedVendorAccountIntegrationTest extends StudioTestSupport {

    @Test
    void aVendorWhoseAccountIsSuspendedIsHiddenEverywhere() throws Exception {
        NewVendor vendor = newVendor("photographers");
        long service = addService(vendor.auth(), "Candid coverage", "photographers");
        long pack = addPackage(vendor.auth(), service, "Half day", 15000);
        String customer = customer();
        long event = createEvent(customer, nextDate(), 60);
        putEmpty("/api/favourites/" + vendor.slug(), customer).andExpect(status().isOk());
        postJson("/api/events/" + event + "/shortlist", customer, """
                {"vendorSlug":"%s"}""".formatted(vendor.slug())).andExpect(status().isCreated());
        String name = jdbc().queryForObject("select business_name from vendor_profiles where id = ?", String.class,
                vendor.id());
        jdbc().update("update vendor_profiles set featured = true where id = ?", vendor.id());
        try {
            mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(status().isOk());
            assertThat(searchFor(name)).contains(vendor.slug());
            assertThat(featured()).contains(vendor.slug());
            mvc.perform(get("/api/packages/compare").param("ids", String.valueOf(pack))).andExpect(status().isOk());
            int listed = approvedVendors();

            suspend(vendor, "SUSPENDED");

            mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(status().isNotFound());
            assertThat(searchFor(name)).doesNotContain(vendor.slug());
            assertThat(approvedVendors()).isEqualTo(listed - 1);
            assertThat(featured()).doesNotContain(vendor.slug());
            mvc.perform(get("/api/packages/compare").param("ids", String.valueOf(pack)))
                    .andExpect(status().isNotFound());
            List<String> favourites = JsonPath.read(getAs("/api/favourites", customer).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString(), "$.data[*].vendor.slug");
            assertThat(favourites).doesNotContain(vendor.slug());
            getAs("/api/events/" + event + "/shortlist", customer)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.items[0].available").value(false));
            requestCall(customer, event, vendor.slug(), pack, null, null).andExpect(status().isNotFound());
            // The vendor's own sign-in is refused too.
            getAs("/api/vendors/me", vendor.auth())
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.error.code").value("ACCOUNT_SUSPENDED"));
        } finally {
            suspend(vendor, "ACTIVE");
            jdbc().update("update vendor_profiles set featured = false where id = ?", vendor.id());
        }
        mvc.perform(get("/api/vendors/" + vendor.slug())).andExpect(status().isOk());
    }

    private void suspend(NewVendor vendor, String status) {
        jdbc().update("update users set status = ? where id = (select user_id from vendor_profiles where id = ?)",
                status, vendor.id());
    }

    private List<String> searchFor(String name) throws Exception {
        String body = mvc.perform(get("/api/vendors").param("q", name).param("size", "48"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.data.items[*].slug");
    }

    private List<String> featured() throws Exception {
        return JsonPath.read(home(), "$.data.featuredVendors[*].slug");
    }

    private int approvedVendors() throws Exception {
        return JsonPath.read(home(), "$.data.stats.approvedVendors");
    }

    private String home() throws Exception {
        return mvc.perform(get("/api/home")).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString();
    }
}
