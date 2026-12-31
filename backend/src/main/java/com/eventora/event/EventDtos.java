package com.eventora.event;

import com.eventora.booking.BookingStatus;
import com.eventora.catalog.EventCategory;
import com.eventora.common.validation.PlainText;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;

/** Request and response shapes for customer events. Times are local to India. */
public final class EventDtos {

    private EventDtos() {
    }

    /** Create or replace an event. {@code customCategoryName} is needed only for the "custom" event type. */
    public record EventRequest(
            @NotBlank @Size(max = 120) @PlainText(lines = false) String title,
            @NotBlank @Size(max = 40) String eventType,
            @Size(max = 80) @PlainText(lines = false) String customCategoryName,
            @Size(max = 2000) @PlainText String description,
            @NotNull LocalDate eventDate,
            LocalTime startTime,
            LocalTime endTime,
            @NotBlank @Size(max = 80) @PlainText(lines = false) String city,
            @Size(max = 300) @PlainText String venueAddress,
            @Min(1) @Max(100_000) Integer guestCount,
            @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal totalBudget) {
    }

    public record EventTypeDto(String code, String name, String icon) {
        public static EventTypeDto from(EventCategory c) {
            return new EventTypeDto(c.getCode(), c.getName(), c.getIcon());
        }
    }

    public record EventDto(Long id, String title, EventTypeDto eventType, String customCategoryName,
                           String description, LocalDate eventDate, LocalTime startTime, LocalTime endTime,
                           String city, String venueAddress, Integer guestCount, BigDecimal totalBudget,
                           EventStatus status, MemberRole myRole, boolean demo, Instant createdAt,
                           Instant updatedAt) {
        static EventDto from(Event e, MemberRole role) {
            return new EventDto(e.getId(), e.getTitle(), EventTypeDto.from(e.getEventCategory()),
                    e.getCustomCategoryName(), e.getDescription(), e.getEventDate(), e.getStartTime(),
                    e.getEndTime(), e.getCity(), e.getVenueAddress(), e.getGuestCount(), e.getTotalBudget(),
                    e.getStatus(), role, e.isDemo(), e.getCreatedAt(), e.getUpdatedAt());
        }
    }

    /**
     * An event with its booking summary. {@code agreedTotal} adds up accepted, confirmed and completed
     * bookings; {@code paidTotal} is net of refunds across all bookings; {@code budgetRemaining} is
     * null when no budget is set; {@code daysToGo} is negative once the date has passed.
     */
    public record EventOverviewDto(EventDto event, Map<BookingStatus, Long> bookingsByStatus, long openBookings,
                                   BigDecimal agreedTotal, BigDecimal paidTotal, BigDecimal budgetRemaining,
                                   long daysToGo) {
    }
}
