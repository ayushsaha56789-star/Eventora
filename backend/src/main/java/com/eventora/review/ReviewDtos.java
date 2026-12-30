package com.eventora.review;

import com.eventora.booking.Booking;
import com.eventora.catalog.EventCategory;
import com.eventora.common.api.PageResponse;
import com.eventora.common.time.IndiaTime;
import com.eventora.common.validation.PlainText;
import com.eventora.event.Event;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.Locale;

/** Verified reviews (docs/PHASE5_API.md, section 6). */
public final class ReviewDtos {

    private ReviewDtos() {
    }

    public record ReviewRequest(
            @NotNull(message = "Choose the booking you are reviewing.") Long bookingId,
            @NotNull(message = "Choose 1 to 5 stars.") @Min(value = 1, message = "Choose 1 to 5 stars.")
            @Max(value = 5, message = "Choose 1 to 5 stars.") Integer rating,
            @Size(max = 80, message = "Use at most 80 characters.") @PlainText(lines = false) String title,
            @NotBlank(message = "Write your review.") @Size(max = 2000, message = "Use at most 2000 characters.")
            @PlainText String body) {
    }

    public record ReplyRequest(
            @NotBlank(message = "Write your reply.") @Size(max = 1000, message = "Use at most 1000 characters.")
            @PlainText String body) {
    }

    public record ReplyDto(String body, Instant createdAt, Instant updatedAt) {
    }

    /**
     * {@code customerName} is the first name and the initial of the last ("Asha V."). {@code eventType}
     * is the listed event type's code, or null when the event used its own type name, which is then
     * {@code eventTypeName}. {@code eventMonth} is {@code YYYY-MM} of the booking, in India time.
     */
    public record ReviewDto(Long id, int rating, String title, String body, String customerName, String eventType,
                            String eventTypeName, String eventMonth, boolean verified, Instant createdAt,
                            ReplyDto reply, boolean demo) {

        static ReviewDto from(Review r) {
            Booking b = r.getBooking();
            Event event = b.getEvent();
            EventCategory type = event.getEventCategory();
            String ownName = event.getCustomCategoryName();
            boolean own = ownName != null && !ownName.isBlank();
            ReplyDto reply = r.getReplyBody() == null ? null
                    : new ReplyDto(r.getReplyBody(), r.getReplyCreatedAt(), r.getReplyUpdatedAt());
            return new ReviewDto(r.getId(), r.getRating(), r.getTitle(), r.getBody(),
                    shortName(b.getCustomer().getFullName()), own ? null : type.getCode(),
                    own ? ownName : type.getName(), YearMonth.from(IndiaTime.dateOf(b.getStartAt())).toString(),
                    true, r.getCreatedAt(), reply, r.isDemo());
        }

        /** "Asha Verma" becomes "Asha V."; a single name stays as it is. */
        static String shortName(String fullName) {
            String[] parts = fullName == null ? new String[0] : fullName.trim().split("\\s+");
            if (parts.length == 0 || parts[0].isEmpty()) {
                return "Customer";
            }
            if (parts.length == 1) {
                return parts[0];
            }
            String last = parts[parts.length - 1];
            String initial = last.substring(0, last.offsetByCodePoints(0, 1)).toUpperCase(Locale.ROOT);
            return parts[0] + " " + initial + ".";
        }
    }

    /** {@code distribution} has five rows, 5 stars first. {@code average} is null with no reviews. */
    public record ReviewSummary(BigDecimal average, int count, List<StarRow> distribution) {
    }

    public record StarRow(int stars, long count) {
    }

    public record ReviewPage(ReviewSummary summary, PageResponse<ReviewDto> reviews) {
    }
}
