package com.eventora.booking;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

/** {@code GET /api/bookings?eventId=}: a customer's bookings for one of their events. */
class BookingListIntegrationTest extends BookingTestSupport {

    @Test
    void customerCanListTheBookingsOfOneEvent() throws Exception {
        String customer = customer();
        long wedding = createEvent(customer, nextDate(), 80);
        long party = createEvent(customer, nextDate(), 30);
        long catering = request(customer, wedding, SAFFRON, null, null, null);
        long photos = request(customer, party, LUMEN, null, null, null);

        getAs("/api/bookings?eventId=" + wedding, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].id", contains((int) catering)))
                .andExpect(jsonPath("$.data.totalItems").value(1));
        getAs("/api/bookings?eventId=" + party, customer)
                .andExpect(jsonPath("$.data.items[*].id", contains((int) photos)));

        // Combined with the status filter.
        getAs("/api/bookings?eventId=" + wedding + "&status=REQUESTED", customer)
                .andExpect(jsonPath("$.data.items", hasSize(1)));
        getAs("/api/bookings?eventId=" + wedding + "&status=CONFIRMED", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(0)));

        // Without the filter, both are listed.
        getAs("/api/bookings", customer)
                .andExpect(jsonPath("$.data.totalItems").value(2));
    }

    @Test
    void anotherCustomersEventIsNotFound() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 20);
        request(owner, event, SAFFRON, null, null, null);

        getAs("/api/bookings?eventId=" + event, customer())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        getAs("/api/bookings?eventId=999999999", owner)
                .andExpect(status().isNotFound());
    }

    @Test
    void vendorsCannotFilterByEvent() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 20);
        request(customer, event, SAFFRON, null, null, null);

        getAs("/api/bookings?eventId=" + event, vendor(SAFFRON_LOGIN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.eventId").isString());
    }
}
