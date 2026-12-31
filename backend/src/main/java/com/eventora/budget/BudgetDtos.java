package com.eventora.budget;

import com.eventora.booking.BookingStatus;
import com.eventora.budget.BudgetCalculator.AlertType;
import com.eventora.common.validation.PlainText;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Request and response shapes for an event's budget. Every amount is in rupees with two decimals,
 * worked out by {@link BudgetCalculator}.
 */
public final class BudgetDtos {

    private BudgetDtos() {
    }

    // ------------------------------------------------------------------ requests

    /**
     * Replaces the event's budget plan: the total (null clears it) and the list of categories.
     * A category with an {@code id} keeps its expenses; categories left out are removed, and their
     * expenses become uncategorised.
     */
    public record BudgetPlanRequest(
            @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal totalBudget,
            @NotNull @Size(max = BudgetService.MAX_CATEGORIES) List<@Valid @NotNull CategoryRequest> categories) {
    }

    /** {@code serviceCode} is a vendor service type (for example "caterers"): its bookings count here. */
    public record CategoryRequest(
            Long id,
            @NotBlank @Size(max = 80) @PlainText(lines = false) String name,
            @Size(max = 40) String serviceCode,
            @NotNull @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal allocated) {
    }

    /** {@code paidAmount} defaults to 0 and can't be more than {@code amount}. */
    public record ExpenseRequest(
            @NotBlank @Size(max = 120) @PlainText(lines = false) String title,
            @NotNull @DecimalMin("0.01") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @DecimalMin("0") @DecimalMax("100000000") @Digits(integer = 10, fraction = 2) BigDecimal paidAmount,
            LocalDate dueDate,
            @Size(max = 500) @PlainText String note,
            Long categoryId) {
    }

    // ------------------------------------------------------------------ responses

    public record ServiceDto(String code, String name, String icon) {
    }

    /** {@code allocated}, {@code remaining} and {@code usedPercent} are null for the uncategorised row. */
    public record CategoryDto(Long id, String name, ServiceDto service, BigDecimal allocated, BigDecimal committed,
                              BigDecimal paid, BigDecimal pending, BigDecimal remaining, Integer usedPercent,
                              boolean over, int bookingCount, int expenseCount) {
    }

    public record TotalsDto(BigDecimal totalBudget, BigDecimal allocated, BigDecimal unallocated, BigDecimal committed,
                            BigDecimal paid, BigDecimal pending, BigDecimal remaining, Integer usedPercent,
                            Integer guestCount, BigDecimal budgetPerGuest, BigDecimal committedPerGuest,
                            BigDecimal openEstimates) {
    }

    /** {@code categoryId} is set for CATEGORY_OVER; {@code amount} is how far over, or for NEAR_LIMIT how much is left. */
    public record AlertDto(AlertType type, Long categoryId, BigDecimal amount) {
    }

    /**
     * A booking as the budget sees it. {@code committed} is what is agreed (or paid, if more); a
     * booking still being discussed commits nothing and shows an {@code estimate} instead: the
     * vendor's open quotation ({@code estimateKind} QUOTE) or else the package price worked out when
     * it was requested (PACKAGE). {@code bookingId} and {@code bookingRef} are given only to the
     * customer who made the booking (other members of the event can't open it).
     */
    public record BookingLineDto(Long bookingId, String bookingRef, String vendorName, String vendorSlug,
                                 ServiceDto service, BookingStatus status, Long categoryId, BigDecimal committed,
                                 BigDecimal paid, BigDecimal estimate, EstimateKind estimateKind, boolean demo) {
    }

    public enum EstimateKind {
        QUOTE,
        PACKAGE
    }

    /** {@code paidBy} is null until someone records which member paid; it is always in the JSON. */
    public record ExpenseDto(Long id, String title, BigDecimal amount, BigDecimal paidAmount, BigDecimal pending,
                             LocalDate dueDate, String note, Long categoryId, String categoryName, Instant createdAt,
                             Instant updatedAt, ExpensePayerDto paidBy) {
    }

    /** The member who paid, with their name when it was recorded (kept after they leave the event). */
    public record ExpensePayerDto(Long memberId, String name) {
    }

    /** {@code memberId} null clears who paid. */
    public record PaidByRequest(@Positive Long memberId) {
    }

    /** {@code canEdit} is false for viewers and once the event is cancelled or completed. */
    public record BudgetDto(Long eventId, boolean canEdit, List<CategoryDto> categories, CategoryDto uncategorised,
                            TotalsDto totals, List<AlertDto> alerts, List<BookingLineDto> bookings,
                            List<ExpenseDto> expenses) {
    }

    /**
     * A sample split of the total by the usual shares for the event type. It is a starting point
     * only, not a quote: amounts are null when the event has no total budget.
     */
    public record SuggestionDto(BigDecimal totalBudget, boolean sample, List<SuggestionRowDto> rows) {
    }

    public record SuggestionRowDto(String name, ServiceDto service, BigDecimal percent, BigDecimal amount,
                                   boolean essential) {
    }
}
