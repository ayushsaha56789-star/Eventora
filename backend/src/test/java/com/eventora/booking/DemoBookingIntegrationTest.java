package com.eventora.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import com.eventora.vendor.StudioTestSupport;
import org.junit.jupiter.api.Test;

/**
 * The demo accounts' passwords are public (B7 security review): the demo customer can book the demo
 * vendors only, so a real vendor never gets requests or messages from a shared account.
 */
class DemoBookingIntegrationTest extends StudioTestSupport {

    @Test
    void theDemoCustomerCannotBookARealVendor() throws Exception {
        NewVendor vendor = newVendor("photographers");
        long pack = addPackage(vendor.auth(), addService(vendor.auth(), "Candid coverage", "photographers"),
                "Half day", 15000);
        String demo = bearer(loginDemo(DemoDataSeeder.CUSTOMER_EMAIL));
        long demoEvent = jdbc().queryForObject("""
                select e.id from events e join users u on u.id = e.owner_id
                where u.email = ? and e.status = 'PLANNING' and e.event_date >= current_date
                order by e.id limit 1""", Long.class, DemoDataSeeder.CUSTOMER_EMAIL);

        requestCall(demo, demoEvent, vendor.slug(), pack, null, null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("DEMO_BOOKING"));
        Integer requests = jdbc().queryForObject("select count(*) from bookings where vendor_profile_id = ?",
                Integer.class, vendor.id());
        assertThat(requests).isZero();

        // A customer with an account of their own can book the same vendor.
        String customer = customer();
        request(customer, createEvent(customer, nextDate(), 40), vendor.slug(), pack, null, null);
    }
}
