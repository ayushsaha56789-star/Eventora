package com.eventora.budget;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Budget arithmetic for one event, in plain Java with {@link BigDecimal} (never floating point and
 * never AI). Money has two decimals and rounds half up.
 *
 * <p>Each cost is a {@link Line}: how much is committed (agreed with a vendor, or an expense) and
 * how much of it is paid. A line whose category is not in the budget counts as uncategorised.
 */
public final class BudgetCalculator {

    /** At or above this share of the total budget, the summary warns that the limit is near. */
    public static final BigDecimal NEAR_LIMIT = new BigDecimal("0.90");

    private static final BigDecimal ZERO = money(BigDecimal.ZERO);
    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private static final BigDecimal ROUND_TO = new BigDecimal("100");

    private BudgetCalculator() {
    }

    public record CategoryInput(Long id, String name, BigDecimal allocated) {
    }

    /** {@code categoryId} null means uncategorised. */
    public record Line(Long categoryId, BigDecimal committed, BigDecimal paid) {
    }

    /** {@code usedPercent} is null when nothing is allocated. {@code remaining} may be negative. */
    public record CategoryResult(Long id, String name, BigDecimal allocated, BigDecimal committed, BigDecimal paid,
                                 BigDecimal pending, BigDecimal remaining, Integer usedPercent, boolean over) {
    }

    /** Figures that need the total budget, or the guest count, are null without it. */
    public record Totals(BigDecimal totalBudget, BigDecimal allocated, BigDecimal unallocated, BigDecimal committed,
                         BigDecimal paid, BigDecimal pending, BigDecimal remaining, Integer usedPercent,
                         Integer guestCount, BigDecimal budgetPerGuest, BigDecimal committedPerGuest) {
    }

    public enum AlertType {
        /** No total budget is set, so nothing can be checked against it. */
        NO_TOTAL,
        /** Committed costs are above the total budget. */
        OVER_BUDGET,
        /** Committed costs have reached 90% of the total budget. */
        NEAR_LIMIT,
        /** The categories add up to more than the total budget. */
        ALLOCATION_EXCEEDS_TOTAL,
        /** A category's committed costs are above what was allocated to it. */
        CATEGORY_OVER
    }

    /** {@code amount} is how far over (or, for NEAR_LIMIT, how much is left). */
    public record Alert(AlertType type, Long categoryId, BigDecimal amount) {
    }

    public record Result(List<CategoryResult> categories, CategoryResult uncategorised, Totals totals,
                         List<Alert> alerts) {
    }

    public static Result calculate(BigDecimal totalBudget, Integer guestCount, List<CategoryInput> categories,
                                   List<Line> lines) {
        Map<Long, BigDecimal[]> sums = new LinkedHashMap<>();
        for (CategoryInput c : categories) {
            sums.put(c.id(), new BigDecimal[] {ZERO, ZERO});
        }
        BigDecimal[] uncategorised = {ZERO, ZERO};
        for (Line line : lines) {
            BigDecimal[] target = line.categoryId() == null ? uncategorised
                    : sums.getOrDefault(line.categoryId(), uncategorised);
            target[0] = target[0].add(money(line.committed()));
            target[1] = target[1].add(money(line.paid()));
        }

        List<CategoryResult> results = new ArrayList<>();
        List<Alert> categoryAlerts = new ArrayList<>();
        BigDecimal allocated = ZERO;
        for (CategoryInput c : categories) {
            BigDecimal[] s = sums.get(c.id());
            CategoryResult r = row(c.id(), c.name(), money(c.allocated()), s[0], s[1]);
            results.add(r);
            allocated = allocated.add(r.allocated());
            if (r.over()) {
                categoryAlerts.add(new Alert(AlertType.CATEGORY_OVER, c.id(), r.committed().subtract(r.allocated())));
            }
        }
        CategoryResult other = row(null, null, null, uncategorised[0], uncategorised[1]);

        BigDecimal committed = other.committed();
        BigDecimal paid = other.paid();
        for (CategoryResult r : results) {
            committed = committed.add(r.committed());
            paid = paid.add(r.paid());
        }
        BigDecimal total = totalBudget == null ? null : money(totalBudget);
        boolean hasGuests = guestCount != null && guestCount > 0;
        Totals totals = new Totals(total, allocated,
                total == null ? null : total.subtract(allocated),
                committed, paid, nonNegative(committed.subtract(paid)),
                total == null ? null : total.subtract(committed),
                percent(committed, total),
                guestCount,
                total == null || !hasGuests ? null : divide(total, guestCount),
                hasGuests ? divide(committed, guestCount) : null);

        List<Alert> alerts = new ArrayList<>();
        if (total == null) {
            alerts.add(new Alert(AlertType.NO_TOTAL, null, null));
        } else {
            if (committed.compareTo(total) > 0) {
                alerts.add(new Alert(AlertType.OVER_BUDGET, null, committed.subtract(total)));
            } else if (total.signum() > 0 && committed.compareTo(total.multiply(NEAR_LIMIT)) >= 0) {
                alerts.add(new Alert(AlertType.NEAR_LIMIT, null, total.subtract(committed)));
            }
            if (allocated.compareTo(total) > 0) {
                alerts.add(new Alert(AlertType.ALLOCATION_EXCEEDS_TOTAL, null, allocated.subtract(total)));
            }
        }
        alerts.addAll(categoryAlerts);
        return new Result(List.copyOf(results), other, totals, List.copyOf(alerts));
    }

    /**
     * Splits {@code total} by the given percentages. Every share but the last is rounded down to
     * the nearest 100 rupees, and the last takes what is left, so the shares always add up to the
     * total exactly. Percentages that do not add up to 100 are scaled to do so.
     */
    public static List<BigDecimal> split(BigDecimal total, List<BigDecimal> percents) {
        Objects.requireNonNull(total, "total");
        if (total.signum() < 0) {
            throw new IllegalArgumentException("The total can't be negative.");
        }
        if (percents.isEmpty()) {
            return List.of();
        }
        BigDecimal exact = money(total);
        BigDecimal sum = percents.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        List<BigDecimal> shares = new ArrayList<>();
        BigDecimal used = ZERO;
        for (int i = 0; i < percents.size() - 1; i++) {
            BigDecimal share = sum.signum() == 0 ? ZERO
                    : exact.multiply(percents.get(i)).divide(sum, 2, RoundingMode.DOWN);
            share = money(share.divide(ROUND_TO, 0, RoundingMode.DOWN).multiply(ROUND_TO));
            shares.add(share);
            used = used.add(share);
        }
        shares.add(exact.subtract(used));
        return List.copyOf(shares);
    }

    private static CategoryResult row(Long id, String name, BigDecimal allocated, BigDecimal committed,
                                      BigDecimal paid) {
        BigDecimal pending = nonNegative(committed.subtract(paid));
        if (allocated == null) {
            return new CategoryResult(id, name, null, committed, paid, pending, null, null, false);
        }
        return new CategoryResult(id, name, allocated, committed, paid, pending, allocated.subtract(committed),
                percent(committed, allocated), committed.compareTo(allocated) > 0);
    }

    private static Integer percent(BigDecimal part, BigDecimal whole) {
        if (whole == null || whole.signum() <= 0) {
            return null;
        }
        return part.multiply(HUNDRED).divide(whole, 0, RoundingMode.HALF_UP).intValueExact();
    }

    private static BigDecimal divide(BigDecimal amount, int by) {
        return amount.divide(BigDecimal.valueOf(by), 2, RoundingMode.HALF_UP);
    }

    private static BigDecimal nonNegative(BigDecimal amount) {
        return amount.signum() < 0 ? ZERO : amount;
    }

    static BigDecimal money(BigDecimal amount) {
        return (amount == null ? BigDecimal.ZERO : amount).setScale(2, RoundingMode.HALF_UP);
    }
}
