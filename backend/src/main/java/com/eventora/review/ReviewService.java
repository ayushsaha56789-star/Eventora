package com.eventora.review;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingRepository;
import com.eventora.booking.BookingStatus;
import com.eventora.common.api.PageResponse;
import com.eventora.common.exception.ApiException;
import com.eventora.review.ReviewDtos.ReplyRequest;
import com.eventora.review.ReviewDtos.ReviewDto;
import com.eventora.review.ReviewDtos.ReviewPage;
import com.eventora.review.ReviewDtos.ReviewRequest;
import com.eventora.review.ReviewDtos.ReviewSummary;
import com.eventora.review.ReviewDtos.StarRow;
import com.eventora.review.ReviewRepository.StarCount;
import com.eventora.user.UserService;
import com.eventora.vendor.StudioAccess;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VendorService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Verified reviews. Only the booking's customer can review it, once, after the vendor marked it
 * COMPLETED. The vendor's rating and review count are worked out again from the stored reviews in
 * the same transaction as each change, with the vendor's row locked so two reviews can't race.
 */
@Service
@RequiredArgsConstructor
public class ReviewService {

    public static final int TITLE_MAX = 80;
    public static final int BODY_MIN = 20;
    public static final int BODY_MAX = 2000;

    private final ReviewRepository reviews;
    private final BookingRepository bookings;
    private final VendorProfileRepository vendorProfiles;
    private final VendorService vendorService;
    private final StudioAccess studio;
    private final UserService users;
    private final Clock clock;

    /** The public reviews of an approved vendor. */
    @Transactional(readOnly = true)
    public ReviewPage forVendor(String slug, int page, int size) {
        return pageOf(vendorService.findApproved(slug).getId(), page, size);
    }

    /** The signed-in vendor's reviews, to read and reply to. */
    @Transactional(readOnly = true)
    public ReviewPage mine(Long userId, int page, int size) {
        return pageOf(studio.vendorId(userId), page, size);
    }

    @Transactional
    public ReviewDto create(Long userId, ReviewRequest request) {
        users.requireActive(userId);
        Booking booking = bookings.findById(request.bookingId())
                .filter(b -> b.getCustomer().getId().equals(userId))
                .orElseThrow(() -> ApiException.notFound("Booking"));
        Long vendorId = booking.getVendorProfile().getId();
        studio.lock(vendorId);
        if (booking.getStatus() != BookingStatus.COMPLETED) {
            throw ApiException.conflict("REVIEW_NOT_ALLOWED",
                    "You can review a booking once the vendor has marked it completed.");
        }
        if (reviews.existsByBookingId(booking.getId())) {
            throw ApiException.conflict("ALREADY_REVIEWED", "You have already reviewed this booking.");
        }
        String body = request.body().strip();
        if (body.length() < BODY_MIN) {
            throw ApiException.invalidFields(Map.of("body",
                    "Write at least " + BODY_MIN + " characters, so others know how it went."));
        }
        String title = request.title() == null || request.title().isBlank() ? null : request.title().strip();
        Review review = reviews.saveAndFlush(new Review(booking, request.rating(), title, body));
        refreshRating(vendorId);
        return ReviewDto.from(review);
    }

    @Transactional
    public ReviewDto reply(Long userId, Long reviewId, ReplyRequest request) {
        Long vendorId = studio.vendorId(userId);
        Review review = reviews.findMine(reviewId, vendorId).orElseThrow(() -> ApiException.notFound("Review"));
        review.reply(request.body().strip(), clock.instant());
        reviews.saveAndFlush(review);
        return ReviewDto.from(review);
    }

    /**
     * Works out the vendor's rating again from the reviews that are shown. Call it with the vendor's
     * row locked ({@link StudioAccess#lock}) whenever a review is added or its status changes.
     */
    @Transactional
    public void refreshRating(Long vendorProfileId) {
        ReviewSummary summary = summaryOf(vendorProfileId);
        vendorProfiles.updateRating(vendorProfileId, summary.average(), summary.count());
    }

    private ReviewPage pageOf(Long vendorProfileId, int page, int size) {
        PageResponse<ReviewDto> list = PageResponse.of(reviews.findShown(vendorProfileId, PageRequest.of(page, size)),
                ReviewDto::from);
        return new ReviewPage(summaryOf(vendorProfileId), list);
    }

    private ReviewSummary summaryOf(Long vendorProfileId) {
        long[] byStars = new long[6];
        for (StarCount row : reviews.countByStars(vendorProfileId)) {
            byStars[row.getStars()] = row.getCount();
        }
        long count = 0;
        long total = 0;
        List<StarRow> distribution = new ArrayList<>(5);
        for (int stars = 5; stars >= 1; stars--) {
            distribution.add(new StarRow(stars, byStars[stars]));
            count += byStars[stars];
            total += stars * byStars[stars];
        }
        BigDecimal average = count == 0 ? null
                : BigDecimal.valueOf(total).divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP);
        return new ReviewSummary(average, Math.toIntExact(count), distribution);
    }
}
