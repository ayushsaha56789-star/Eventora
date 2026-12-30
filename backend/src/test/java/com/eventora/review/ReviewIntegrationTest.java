package com.eventora.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.common.time.IndiaTime;
import com.eventora.vendor.StudioTestSupport;
import com.jayway.jsonpath.JsonPath;
import java.sql.Timestamp;
import java.time.YearMonth;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

/** Verified reviews: only after a completed booking, once, by its customer; the vendor's rating follows. */
class ReviewIntegrationTest extends StudioTestSupport {

    private static final String GOOD = "Lovely food, on time, and the team cleaned up after.";

    @Autowired
    ReviewService reviewService;

    @Test
    void aCompletedBookingCanBeReviewedOnceAndTheRatingFollows() throws Exception {
        NewVendor vendor = newVendor("caterers");
        long service = addService(vendor.auth(), "Buffet", "caterers");
        long pkg = addPackage(vendor.auth(), service, "Buffet for 50", 15000);
        String asha = customerNamed("Asha Verma");
        String ravi = customerNamed("Ravi");

        // Not before the vendor has marked it completed.
        long confirmed = confirmedBooking(asha, vendor, pkg);
        postJson("/api/reviews", asha, review(confirmed, 5, GOOD))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("REVIEW_NOT_ALLOWED"));
        getAs("/api/bookings/" + confirmed, asha)
                .andExpect(jsonPath("$.data.booking.actions", not(hasItem("REVIEW"))));

        long first = completedBooking(asha, vendor, pkg);
        getAs("/api/bookings/" + first, asha)
                .andExpect(jsonPath("$.data.booking.actions", hasItem("REVIEW")));
        getAs("/api/bookings/" + first, vendor.auth())
                .andExpect(jsonPath("$.data.booking.actions", not(hasItem("REVIEW"))));

        // Someone else's booking is not found; a vendor can't write reviews at all.
        postJson("/api/reviews", ravi, review(first, 1, GOOD)).andExpect(status().isNotFound());
        postJson("/api/reviews", vendor.auth(), review(first, 5, GOOD)).andExpect(status().isForbidden());
        mvc.perform(post("/api/reviews").contentType(MediaType.APPLICATION_JSON).content(review(first, 5, GOOD)))
                .andExpect(status().isUnauthorized());

        // Checked before saving: stars from 1 to 5, and a body of real words.
        postJson("/api/reviews", asha, review(first, 6, GOOD))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.rating").value("Choose 1 to 5 stars."));
        postJson("/api/reviews", asha, review(first, 5, "  Great!            "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").isString());

        String eventMonth = YearMonth.from(IndiaTime.dateOf(jdbc().queryForObject(
                "select start_at from bookings where id = ?", Timestamp.class, first).toInstant())).toString();
        String created = postJson("/api/reviews", asha, """
                {"bookingId":%d,"rating":5,"title":"  Would book again  ","body":"  %s  "}
                """.formatted(first, GOOD))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Thank you. Your review is published."))
                .andExpect(jsonPath("$.data.rating").value(5))
                .andExpect(jsonPath("$.data.title").value("Would book again"))
                .andExpect(jsonPath("$.data.body").value(GOOD))
                .andExpect(jsonPath("$.data.customerName").value("Asha V."))
                .andExpect(jsonPath("$.data.eventType").value("birthday"))
                .andExpect(jsonPath("$.data.eventMonth").value(eventMonth))
                .andExpect(jsonPath("$.data.verified").value(true))
                .andExpect(jsonPath("$.data.reply").doesNotExist())
                .andExpect(jsonPath("$.data.demo").value(false))
                .andReturn().getResponse().getContentAsString();
        long ashaReview = ((Number) JsonPath.read(created, "$.data.id")).longValue();

        // Once a booking.
        postJson("/api/reviews", asha, review(first, 4, GOOD))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("ALREADY_REVIEWED"));
        getAs("/api/bookings/" + first, asha)
                .andExpect(jsonPath("$.data.booking.actions", not(hasItem("REVIEW"))));

        long second = completedBooking(ravi, vendor, pkg);
        long raviReview = id(postJson("/api/reviews", ravi, review(second, 2, "Food was cold by the time it was served."))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.customerName").value("Ravi"))
                .andExpect(jsonPath("$.data.title").doesNotExist()));

        // The public list: newest first, with the star summary; the profile shows the same rating.
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.summary.average").value(3.5))
                .andExpect(jsonPath("$.data.summary.count").value(2))
                .andExpect(jsonPath("$.data.summary.distribution[0].stars").value(5))
                .andExpect(jsonPath("$.data.summary.distribution[0].count").value(1))
                .andExpect(jsonPath("$.data.summary.distribution[3].stars").value(2))
                .andExpect(jsonPath("$.data.summary.distribution[3].count").value(1))
                .andExpect(jsonPath("$.data.summary.distribution[4].count").value(0))
                .andExpect(jsonPath("$.data.reviews.totalItems").value(2))
                .andExpect(jsonPath("$.data.reviews.items[0].id").value((int) raviReview))
                .andExpect(jsonPath("$.data.reviews.items[1].id").value((int) ashaReview));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.ratingAvg").value(3.5))
                .andExpect(jsonPath("$.data.reviewCount").value(2));
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews?size=1&page=1"))
                .andExpect(jsonPath("$.data.reviews.items.length()").value(1))
                .andExpect(jsonPath("$.data.reviews.items[0].id").value((int) ashaReview));
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews?size=51")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/vendors/" + PETAL_PATH + "/reviews")).andExpect(status().isNotFound());
    }

    @Test
    void theVendorRepliesToTheirOwnReviewsOnly() throws Exception {
        NewVendor vendor = newVendor("bakers");
        long pkg = addPackage(vendor.auth(), addService(vendor.auth(), "Cakes", "bakers"), "Two-tier cake", 6000);
        String customer = customerNamed("Meera Iyer");
        long booking = completedBooking(customer, vendor, pkg);
        long review = id(postJson("/api/reviews", customer, review(booking, 4, GOOD)).andExpect(status().isCreated()));

        putJson("/api/reviews/" + review + "/reply", vendor(MARIGOLD_LOGIN), reply("Thank you!"))
                .andExpect(status().isNotFound());
        putJson("/api/reviews/" + review + "/reply", customer, reply("Thank you!"))
                .andExpect(status().isForbidden());
        putJson("/api/reviews/" + review + "/reply", vendor.auth(), reply("   "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").value("Write your reply."));

        String firstReply = putJson("/api/reviews/" + review + "/reply", vendor.auth(), reply("  Thank you, Meera!  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Reply saved."))
                .andExpect(jsonPath("$.data.reply.body").value("Thank you, Meera!"))
                .andReturn().getResponse().getContentAsString();
        String repliedAt = JsonPath.read(firstReply, "$.data.reply.createdAt");

        // Replacing the reply keeps when it was first written.
        putJson("/api/reviews/" + review + "/reply", vendor.auth(), reply("Thank you, Meera. See you soon!"))
                .andExpect(jsonPath("$.data.reply.body").value("Thank you, Meera. See you soon!"))
                .andExpect(jsonPath("$.data.reply.createdAt").value(repliedAt));

        getAs("/api/vendors/me/reviews", vendor.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.summary.count").value(1))
                .andExpect(jsonPath("$.data.reviews.items[0].reply.body").value("Thank you, Meera. See you soon!"));
        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews"))
                .andExpect(jsonPath("$.data.reviews.items[0].customerName").value("Meera I."))
                .andExpect(jsonPath("$.data.reviews.items[0].reply.body").value("Thank you, Meera. See you soon!"));
        getAs("/api/vendors/me/reviews", customer).andExpect(status().isForbidden());
    }

    @Test
    void hiddenReviewsLeaveTheListAndTheRatingFlaggedOnesStay() throws Exception {
        NewVendor vendor = newVendor("decorators");
        long pkg = addPackage(vendor.auth(), addService(vendor.auth(), "Stage", "decorators"), "Stage decor", 9000);
        String one = customerNamed("Kiran Rao");
        String two = customerNamed("Neha Shah");
        long five = id(postJson("/api/reviews", one, review(completedBooking(one, vendor, pkg), 5, GOOD))
                .andExpect(status().isCreated()));
        long one1 = id(postJson("/api/reviews", two, review(completedBooking(two, vendor, pkg), 1, GOOD))
                .andExpect(status().isCreated()));

        // What an admin's moderation (B3) will do: change the status, then work the rating out again.
        jdbc().update("update reviews set status = 'HIDDEN' where id = ?", one1);
        jdbc().update("update reviews set status = 'FLAGGED' where id = ?", five);
        reviewService.refreshRating(vendor.id());

        mvc.perform(get("/api/vendors/" + vendor.slug() + "/reviews"))
                .andExpect(jsonPath("$.data.summary.average").value(5.0))
                .andExpect(jsonPath("$.data.summary.count").value(1))
                .andExpect(jsonPath("$.data.reviews.totalItems").value(1))
                .andExpect(jsonPath("$.data.reviews.items[0].id").value((int) five));
        mvc.perform(get("/api/vendors/" + vendor.slug()))
                .andExpect(jsonPath("$.data.ratingAvg").value(5.0))
                .andExpect(jsonPath("$.data.reviewCount").value(1));
    }

    @Test
    void shortensNamesToAFirstNameAndAnInitial() {
        assertThat(ReviewDtos.ReviewDto.shortName("Asha Verma")).isEqualTo("Asha V.");
        assertThat(ReviewDtos.ReviewDto.shortName("  Asha   kumari verma ")).isEqualTo("Asha V.");
        assertThat(ReviewDtos.ReviewDto.shortName("Ravi")).isEqualTo("Ravi");
        assertThat(ReviewDtos.ReviewDto.shortName("अनीता शर्मा")).isEqualTo("अनीता श.");
        assertThat(ReviewDtos.ReviewDto.shortName("   ")).isEqualTo("Customer");
        assertThat(ReviewDtos.ReviewDto.shortName(null)).isEqualTo("Customer");
    }

    private static String review(long bookingId, int rating, String body) {
        return """
                {"bookingId":%d,"rating":%d,"body":"%s"}
                """.formatted(bookingId, rating, body);
    }

    private static String reply(String body) {
        return "{\"body\":\"%s\"}".formatted(body);
    }
}
