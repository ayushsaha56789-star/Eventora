package com.eventora.booking;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.demo.DemoDataSeeder;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** The booking workflow through the HTTP API, as the customer and vendor apps use it. */
class BookingFlowIntegrationTest extends BookingTestSupport {

    @Test
    void packageRequestIsAcceptedConfirmedPaidAndRefunded() throws Exception {
        String customer = customer();
        String saffron = vendor(SAFFRON_LOGIN);
        long event = createEvent(customer, nextDate(), 100);
        long snacks = packageId(SAFFRON, "Snacks & High Tea");

        // The estimate is worked out in Java: 250 per guest x 100 guests.
        long id = request(customer, event, SAFFRON, snacks, null, null);
        getAs("/api/bookings/" + id, customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("REQUESTED"))
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("NOT_REQUIRED"))
                .andExpect(jsonPath("$.data.booking.estimatedAmount").value(25000.00))
                .andExpect(jsonPath("$.data.booking.guestCount").value(100))
                .andExpect(jsonPath("$.data.booking.startTime").value("17:00:00"))
                .andExpect(jsonPath("$.data.booking.servicePackage.name").value("Snacks & High Tea"))
                .andExpect(jsonPath("$.data.booking.bookingRef").isString())
                .andExpect(jsonPath("$.data.booking.actions", containsInAnyOrder("CANCEL", "MESSAGE")))
                .andExpect(jsonPath("$.data.history[*].toStatus", contains("REQUESTED")));

        // The vendor sees it, without the customer's contact details.
        getAs("/api/bookings?status=REQUESTED", saffron)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].id", hasItem((int) id)));
        getAs("/api/bookings/" + id, saffron)
                .andExpect(jsonPath("$.data.booking.customer.name").value("Test Customer"))
                .andExpect(jsonPath("$.data.booking.customer.email").doesNotExist())
                .andExpect(jsonPath("$.data.booking.actions",
                        containsInAnyOrder("SEND_QUOTATION", "ACCEPT", "REJECT", "MESSAGE")));

        // Only the vendor can accept or confirm.
        postEmpty("/api/bookings/" + id + "/accept", customer)
                .andExpect(status().isForbidden());
        postEmpty("/api/bookings/" + id + "/accept", saffron)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.booking.agreedAmount").value(25000.00))
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("PENDING"));
        postEmpty("/api/bookings/" + id + "/confirm", customer)
                .andExpect(status().isForbidden());
        postEmpty("/api/bookings/" + id + "/confirm", saffron)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.booking.confirmedAt").isString());

        // A payment the customer records waits for the vendor; only confirmed ones count.
        long advance = pay(customer, id, "5000", "ADVANCE");
        getAs("/api/bookings/" + id, customer)
                .andExpect(jsonPath("$.data.payments[0].status").value("RECORDED"))
                .andExpect(jsonPath("$.data.payments[0].recordedBy").value("CUSTOMER"))
                .andExpect(jsonPath("$.data.booking.amountPaid").value(0.0))
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("PENDING"));
        postEmpty("/api/payments/" + advance + "/confirm", customer)
                .andExpect(status().isForbidden());
        postEmpty("/api/payments/" + advance + "/confirm", saffron)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.payments[0].status").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.booking.amountPaid").value(5000.00))
                .andExpect(jsonPath("$.data.booking.balanceDue").value(20000.00))
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("PARTIALLY_PAID"));
        postEmpty("/api/payments/" + advance + "/confirm", saffron)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PAYMENT_NOT_PENDING"));

        // The vendor records the rest; nothing more can be paid.
        pay(saffron, id, "20000", "FINAL");
        getAs("/api/bookings/" + id, customer)
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("FULLY_PAID"))
                .andExpect(jsonPath("$.data.booking.balanceDue").value(0.0))
                .andExpect(jsonPath("$.data.booking.actions", not(hasItem("RECORD_PAYMENT"))));
        postJson("/api/bookings/" + id + "/payments", customer, """
                {"amount":1,"kind":"INSTALMENT","method":"CASH"}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("OVERPAYMENT"));

        // A refund is a new confirmed record against a payment, never more than was paid.
        postJson("/api/payments/" + advance + "/refund", saffron, """
                {"amount":5000,"method":"UPI","reference":"R-1"}""")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.booking.amountRefunded").value(5000.00))
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("PARTIALLY_PAID"))
                .andExpect(jsonPath("$.data.payments[2].kind").value("REFUND"))
                .andExpect(jsonPath("$.data.payments[2].refundOfId").value((int) advance))
                .andExpect(jsonPath("$.data.payments[0].refundable").value(0.0));
        postJson("/api/payments/" + advance + "/refund", saffron, """
                {"amount":1,"method":"UPI"}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("REFUND_TOO_LARGE"));

        // It cannot be completed before it starts.
        postEmpty("/api/bookings/" + id + "/complete", saffron)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("TOO_EARLY_TO_COMPLETE"));

        getAs("/api/bookings/" + id + "/history", customer)
                .andExpect(jsonPath("$.data[*].toStatus", contains("REQUESTED", "ACCEPTED", "CONFIRMED")))
                .andExpect(jsonPath("$.data[1].changedBy").value("VENDOR"));
        getAs("/api/notifications/unread-count", customer)
                .andExpect(jsonPath("$.data.count", greaterThan(0)));
    }

    @Test
    void quotationsCanBeRevisedAndOnlyTheLatestCanBeAccepted() throws Exception {
        String customer = customer();
        String sugarloom = vendor(SUGARLOOM_LOGIN);
        long event = createEvent(customer, nextDate(), 40);
        long id = request(customer, event, SUGARLOOM, null, null, null);

        // No package means no known price: the vendor has to quote.
        postEmpty("/api/bookings/" + id + "/accept", sugarloom)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("QUOTATION_REQUIRED"));
        postJson("/api/bookings/" + id + "/quotations", sugarloom, """
                {"amount":5000,"validUntil":"%s","lineItems":[{"label":"Cake","amount":3000},{"label":"Cupcakes","amount":1000}]}
                """.formatted(today().plusDays(5)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.amount").exists());
        postJson("/api/bookings/" + id + "/quotations", sugarloom, """
                {"amount":1000,"advanceAmount":2000,"validUntil":"%s"}""".formatted(today().minusDays(1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.advanceAmount").exists())
                .andExpect(jsonPath("$.error.fields.validUntil").exists());
        postJson("/api/bookings/" + id + "/quotations", customer, """
                {"amount":1000,"validUntil":"%s"}""".formatted(today().plusDays(5)))
                .andExpect(status().isForbidden());

        long first = quote(sugarloom, id, "4000", "1000");
        getAs("/api/bookings/" + id, customer)
                .andExpect(jsonPath("$.data.booking.status").value("QUOTATION_SENT"))
                .andExpect(jsonPath("$.data.booking.actions",
                        containsInAnyOrder("ACCEPT_QUOTATION", "DECLINE_QUOTATION", "CANCEL", "MESSAGE")));
        long second = quote(sugarloom, id, "4500", "1500");
        getAs("/api/bookings/" + id + "/quotations", customer)
                .andExpect(jsonPath("$.data[*].versionNo", contains(2, 1)))
                .andExpect(jsonPath("$.data[*].status", contains("SENT", "SUPERSEDED")));

        // Quotations are answered by the customer only, and only the waiting one.
        postEmpty("/api/quotations/" + second + "/accept", sugarloom)
                .andExpect(status().isForbidden());
        postEmpty("/api/quotations/" + first + "/accept", customer)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("QUOTATION_NOT_OPEN"));
        postEmpty("/api/quotations/" + second + "/accept", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.booking.agreedAmount").value(4500.00))
                .andExpect(jsonPath("$.data.booking.advanceAmount").value(1500.00))
                .andExpect(jsonPath("$.data.quotations[0].status").value("ACCEPTED"));

        postEmpty("/api/bookings/" + id + "/confirm", sugarloom).andExpect(status().isOk());
        pay(sugarloom, id, "1500", "ADVANCE");
        getAs("/api/bookings/" + id, customer)
                .andExpect(jsonPath("$.data.booking.paymentStatus").value("ADVANCE_PAID"))
                .andExpect(jsonPath("$.data.booking.balanceDue").value(3000.00));
    }

    @Test
    void decliningAQuotationClosesTheRequestAndANewOneCanBeSent() throws Exception {
        String customer = customer();
        String sugarloom = vendor(SUGARLOOM_LOGIN);
        long event = createEvent(customer, nextDate(), 20);
        long id = request(customer, event, SUGARLOOM, null, null, null);
        long quotation = quote(sugarloom, id, "3000", "0");

        postJson("/api/quotations/" + quotation + "/decline", customer, """
                {"reason":"Over our budget"}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("REJECTED"))
                .andExpect(jsonPath("$.data.booking.rejectionReason").value("Over our budget"))
                .andExpect(jsonPath("$.data.quotations[0].status").value("DECLINED"));
        postJson("/api/bookings/" + id + "/quotations", sugarloom, """
                {"amount":2500,"advanceAmount":0,"validUntil":"%s"}""".formatted(today().plusDays(7)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
        postJson("/api/quotations/" + quotation + "/accept", customer, "{}")
                .andExpect(status().isConflict());

        // The closed request no longer blocks a fresh one to the same vendor.
        long again = request(customer, event, SUGARLOOM, null, null, null);
        quote(sugarloom, again, "2500", "0");
        getAs("/api/bookings/" + again, customer)
                .andExpect(jsonPath("$.data.booking.status").value("QUOTATION_SENT"));
    }

    @Test
    void invalidMovesAreRefused() throws Exception {
        String customer = customer();
        String marigold = vendor(MARIGOLD_LOGIN);
        long event = createEvent(customer, nextDate(), 40);
        long id = request(customer, event, MARIGOLD, packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00");

        postEmpty("/api/bookings/" + id + "/confirm", marigold)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
        postJson("/api/bookings/" + id + "/cancel", marigold, """
                {"reason":"Not available"}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("USE_REJECT"));
        postJson("/api/bookings/" + id + "/reject", marigold, """
                {"reason":"x"}""")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").exists());

        postJson("/api/bookings/" + id + "/cancel", customer, """
                {"reason":"Plans changed"}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.booking.status").value("CANCELLED"))
                .andExpect(jsonPath("$.data.booking.cancelledBy").value("CUSTOMER"))
                .andExpect(jsonPath("$.data.booking.balanceDue").doesNotExist())
                .andExpect(jsonPath("$.data.booking.actions", contains("MESSAGE")));
        postEmpty("/api/bookings/" + id + "/accept", marigold)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
        postJson("/api/bookings/" + id + "/cancel", customer, """
                {"reason":"Again"}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
        postJson("/api/bookings/" + id + "/payments", customer, """
                {"amount":100,"kind":"ADVANCE","method":"CASH"}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("PAYMENTS_NOT_OPEN"));

        // Once cancelled, the same package can be requested again.
        request(customer, event, MARIGOLD, packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00");
    }

    @Test
    void requestsAreValidated() throws Exception {
        String customer = customer();
        long event = createEvent(customer, nextDate(), 400);
        long balloons = packageId(MARIGOLD, "Birthday Balloon Setup");

        // The balloon set-up is for up to 50 guests; the event has 400.
        requestCall(customer, event, MARIGOLD, balloons, null, null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.guestCount").exists());
        requestCall(customer, event, MARIGOLD, packageId(SAFFRON, "Snacks & High Tea"), null, null)
                .andExpect(status().isNotFound());
        requestCall(customer, event, PETAL_PATH, null, null, null)
                .andExpect(status().isNotFound());
        requestCall(customer, event, MARIGOLD, null, "18:00", "17:00")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.endTime").exists());

        long wedding = packageId(MARIGOLD, "Wedding Mandap & Stage");
        request(customer, event, MARIGOLD, wedding, null, null);
        requestCall(customer, event, MARIGOLD, wedding, null, null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("DUPLICATE_REQUEST"));
    }

    @Test
    void bookingsArePrivateToTheirTwoParties() throws Exception {
        String customer = customer();
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD, null, null, null);
        String otherCustomer = customer();
        String otherVendor = vendor(BEAT_BAZAAR_LOGIN);
        String admin = bearer(loginDemo(DemoDataSeeder.ADMIN_EMAIL));

        mvc.perform(get("/api/bookings/" + id)).andExpect(status().isUnauthorized());
        getAs("/api/bookings/" + id, otherCustomer)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        getAs("/api/bookings/" + id, otherVendor).andExpect(status().isNotFound());
        postEmpty("/api/bookings/" + id + "/accept", otherVendor).andExpect(status().isNotFound());
        getAs("/api/bookings/" + id, admin).andExpect(status().isForbidden());
        getAs("/api/bookings", otherCustomer)
                .andExpect(jsonPath("$.data.items", hasSize(0)));

        // Sending a request is for customers only.
        postJson("/api/bookings", vendor(MARIGOLD_LOGIN), "{}").andExpect(status().isForbidden());
        postJson("/api/bookings", admin, "{}").andExpect(status().isForbidden());
        postEmpty("/api/payments/1/confirm", customer).andExpect(status().isForbidden());
        postEmpty("/api/quotations/1/accept", otherVendor).andExpect(status().isForbidden());
    }

    @Test
    void messagesReachTheOtherPartyAndAreMarkedRead() throws Exception {
        String customer = customer();
        String marigold = vendor(MARIGOLD_LOGIN);
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD, null, null, null);

        postJson("/api/bookings/" + id + "/messages", customer, """
                {"body":"  Can you do a pastel theme?  "}""")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.body").value("Can you do a pastel theme?"))
                .andExpect(jsonPath("$.data.mine").value(true));
        postJson("/api/bookings/" + id + "/messages", customer, """
                {"body":"   "}""")
                .andExpect(status().isBadRequest());

        getAs("/api/bookings/" + id, marigold)
                .andExpect(jsonPath("$.data.booking.unreadMessages").value(1));
        getAs("/api/bookings/" + id + "/messages", marigold)
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].mine").value(false))
                .andExpect(jsonPath("$.data[0].senderRole").value("CUSTOMER"))
                .andExpect(jsonPath("$.data[0].senderName").value("Test Customer"));
        getAs("/api/bookings/" + id, marigold)
                .andExpect(jsonPath("$.data.booking.unreadMessages").value(0));

        postJson("/api/bookings/" + id + "/messages", marigold, """
                {"body":"Yes, pastel works."}""").andExpect(status().isCreated());
        getAs("/api/bookings/" + id + "/messages", customer)
                .andExpect(jsonPath("$.data[*].senderRole", contains("CUSTOMER", "VENDOR")))
                .andExpect(jsonPath("$.data[1].senderName").value("Marigold Moments Decor"));
    }

    @Test
    void notificationsCanBeReadOneByOneOrAllAtOnce() throws Exception {
        String customer = customer();
        String marigold = vendor(MARIGOLD_LOGIN);
        long id = request(customer, createEvent(customer, nextDate(), 40), MARIGOLD,
                packageId(MARIGOLD, "Birthday Balloon Setup"), "14:00", "17:00");
        postEmpty("/api/bookings/" + id + "/accept", marigold).andExpect(status().isOk());
        postEmpty("/api/bookings/" + id + "/confirm", marigold).andExpect(status().isOk());

        String body = getAs("/api/notifications", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].type", contains("BOOKING_CONFIRMED", "BOOKING_ACCEPTED")))
                .andReturn().getResponse().getContentAsString();
        int newest = com.jayway.jsonpath.JsonPath.read(body, "$.data.items[0].id");
        getAs("/api/notifications/unread-count", customer).andExpect(jsonPath("$.data.count").value(2));

        postEmpty("/api/notifications/" + newest + "/read", customer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.read").value(true));
        getAs("/api/notifications/unread-count", customer).andExpect(jsonPath("$.data.count").value(1));
        postEmpty("/api/notifications/read-all", customer)
                .andExpect(jsonPath("$.data.updated").value(1));
        getAs("/api/notifications/unread-count", customer).andExpect(jsonPath("$.data.count").value(0));

        // Someone else's notification is not found.
        postEmpty("/api/notifications/" + newest + "/read", customer()).andExpect(status().isNotFound());
        mvc.perform(post("/api/notifications/read-all")).andExpect(status().isUnauthorized());
    }

    @Test
    void theDemoCustomerHasASampleEventWithBookingsInThreeStages() throws Exception {
        String demo = bearer(loginDemo(DemoDataSeeder.CUSTOMER_EMAIL));
        getAs("/api/events", demo)
                .andExpect(jsonPath("$.data[*].title", hasItem("Ananya's birthday party (demo)")))
                .andExpect(jsonPath("$.data[0].demo").value(true));
        getAs("/api/bookings?size=50", demo)
                .andExpect(jsonPath("$.data.items[?(@.vendor.slug == '" + MARIGOLD + "')].status",
                        contains("REQUESTED")))
                .andExpect(jsonPath("$.data.items[?(@.vendor.slug == '" + SUGARLOOM + "')].status",
                        contains("QUOTATION_SENT")))
                .andExpect(jsonPath("$.data.items[?(@.vendor.slug == '" + LUMEN + "')].status",
                        contains("CONFIRMED")))
                .andExpect(jsonPath("$.data.items[?(@.vendor.slug == '" + LUMEN + "')].paymentStatus",
                        contains("ADVANCE_PAID")))
                .andExpect(jsonPath("$.data.items[?(@.demo == false)]", hasSize(0)));
        getAs("/api/bookings?status=REQUESTED", vendor(MARIGOLD_LOGIN))
                .andExpect(jsonPath("$.data.items[*].customer.name", hasItem("Demo Customer")));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, demo))
                .andExpect(jsonPath("$.data.totalItems", greaterThan(0)));
    }
}
