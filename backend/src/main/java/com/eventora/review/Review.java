package com.eventora.review;

import com.eventora.booking.Booking;
import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A customer's review of one COMPLETED booking, so every review is verified. The customer's name,
 * the event type and the month are read from the booking when the review is shown.
 */
@Getter
@Entity
@Table(name = "reviews")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Review extends BaseEntity {

    @Column(name = "vendor_profile_id", nullable = false, updatable = false)
    private Long vendorProfileId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false, updatable = false)
    private Booking booking;

    @Column(name = "customer_id", nullable = false, updatable = false)
    private Long customerId;

    @Column(nullable = false, updatable = false)
    private int rating;

    @Column(length = 80, updatable = false)
    private String title;

    @Column(nullable = false, length = 2000, updatable = false)
    private String body;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ReviewStatus status = ReviewStatus.PUBLISHED;

    @Column(name = "reply_body", length = 1000)
    private String replyBody;

    @Column(name = "reply_created_at")
    private Instant replyCreatedAt;

    @Column(name = "reply_updated_at")
    private Instant replyUpdatedAt;

    @Column(name = "is_demo", nullable = false, updatable = false)
    private boolean demo;

    Review(Booking booking, int rating, String title, String body) {
        this.vendorProfileId = booking.getVendorProfile().getId();
        this.booking = booking;
        this.customerId = booking.getCustomer().getId();
        this.rating = rating;
        this.title = title;
        this.body = body;
        this.demo = booking.isDemo();
    }

    /** Adds the vendor's public reply, or replaces it. The first reply's time is kept. */
    void reply(String body, Instant now) {
        this.replyBody = body;
        if (replyCreatedAt == null) {
            replyCreatedAt = now;
        }
        replyUpdatedAt = now;
    }

    public boolean isVisible() {
        return status != ReviewStatus.HIDDEN;
    }
}
