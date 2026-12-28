package com.eventora.budget;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.budget.BudgetCalculator.AlertType;
import com.eventora.budget.BudgetCalculator.CategoryInput;
import com.eventora.budget.BudgetCalculator.CategoryResult;
import com.eventora.budget.BudgetCalculator.Line;
import com.eventora.budget.BudgetCalculator.Result;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class BudgetCalculatorTest {

    private static BigDecimal rs(String amount) {
        return new BigDecimal(amount);
    }

    @Test
    void addsUpEachCategoryAndTheTotals() {
        Result r = BudgetCalculator.calculate(rs("200000"), 100,
                List.of(new CategoryInput(1L, "Venue", rs("80000")), new CategoryInput(2L, "Catering", rs("70000"))),
                List.of(new Line(1L, rs("75000"), rs("20000")),
                        new Line(2L, rs("30000"), rs("0")),
                        new Line(2L, rs("12500.50"), rs("12500.50")),
                        new Line(null, rs("5000"), rs("1000"))));

        CategoryResult venue = r.categories().get(0);
        assertThat(venue.allocated()).isEqualByComparingTo("80000");
        assertThat(venue.committed()).isEqualByComparingTo("75000");
        assertThat(venue.paid()).isEqualByComparingTo("20000");
        assertThat(venue.pending()).isEqualByComparingTo("55000");
        assertThat(venue.remaining()).isEqualByComparingTo("5000");
        assertThat(venue.usedPercent()).isEqualTo(94);
        assertThat(venue.over()).isFalse();

        CategoryResult catering = r.categories().get(1);
        assertThat(catering.committed()).isEqualByComparingTo("42500.50");
        assertThat(catering.paid()).isEqualByComparingTo("12500.50");
        assertThat(catering.remaining()).isEqualByComparingTo("27499.50");
        assertThat(catering.usedPercent()).isEqualTo(61);

        assertThat(r.uncategorised().committed()).isEqualByComparingTo("5000");
        assertThat(r.uncategorised().allocated()).isNull();
        assertThat(r.uncategorised().remaining()).isNull();

        var t = r.totals();
        assertThat(t.totalBudget()).isEqualByComparingTo("200000");
        assertThat(t.allocated()).isEqualByComparingTo("150000");
        assertThat(t.unallocated()).isEqualByComparingTo("50000");
        assertThat(t.committed()).isEqualByComparingTo("122500.50");
        assertThat(t.paid()).isEqualByComparingTo("33500.50");
        assertThat(t.pending()).isEqualByComparingTo("89000");
        assertThat(t.remaining()).isEqualByComparingTo("77499.50");
        assertThat(t.usedPercent()).isEqualTo(61);
        assertThat(t.budgetPerGuest()).isEqualByComparingTo("2000");
        assertThat(t.committedPerGuest()).isEqualByComparingTo("1225.01");
        assertThat(r.alerts()).isEmpty();
        // Every amount comes back with two decimals.
        assertThat(t.committed().scale()).isEqualTo(2);
        assertThat(venue.pending().scale()).isEqualTo(2);
    }

    @Test
    void aLineForACategoryThatIsNotInTheBudgetIsUncategorised() {
        Result r = BudgetCalculator.calculate(rs("1000"), null, List.of(new CategoryInput(1L, "Venue", rs("500"))),
                List.of(new Line(99L, rs("300"), rs("0"))));
        assertThat(r.categories().get(0).committed()).isEqualByComparingTo("0");
        assertThat(r.uncategorised().committed()).isEqualByComparingTo("300");
    }

    @Test
    void warnsWhenOverTheTotalAndWhenACategoryIsOver() {
        Result r = BudgetCalculator.calculate(rs("100000"), 50,
                List.of(new CategoryInput(1L, "Venue", rs("60000")), new CategoryInput(2L, "Decor", rs("50000"))),
                List.of(new Line(1L, rs("70000"), rs("0")), new Line(2L, rs("40000"), rs("0"))));

        assertThat(r.alerts()).extracting(a -> a.type())
                .containsExactly(AlertType.OVER_BUDGET, AlertType.ALLOCATION_EXCEEDS_TOTAL, AlertType.CATEGORY_OVER);
        assertThat(r.alerts().get(0).amount()).isEqualByComparingTo("10000");
        assertThat(r.alerts().get(1).amount()).isEqualByComparingTo("10000");
        assertThat(r.alerts().get(2).categoryId()).isEqualTo(1L);
        assertThat(r.alerts().get(2).amount()).isEqualByComparingTo("10000");
        assertThat(r.totals().remaining()).isEqualByComparingTo("-10000");
        assertThat(r.totals().usedPercent()).isEqualTo(110);
        assertThat(r.categories().get(0).over()).isTrue();
        assertThat(r.categories().get(0).remaining()).isEqualByComparingTo("-10000");
    }

    @Test
    void warnsWhenNinetyPercentIsCommitted() {
        Result at89 = BudgetCalculator.calculate(rs("100000"), null, List.of(),
                List.of(new Line(null, rs("89999.99"), rs("0"))));
        assertThat(at89.alerts()).isEmpty();

        Result at90 = BudgetCalculator.calculate(rs("100000"), null, List.of(),
                List.of(new Line(null, rs("90000"), rs("0"))));
        assertThat(at90.alerts()).extracting(a -> a.type()).containsExactly(AlertType.NEAR_LIMIT);
        assertThat(at90.alerts().get(0).amount()).isEqualByComparingTo("10000");

        Result exactly = BudgetCalculator.calculate(rs("100000"), null, List.of(),
                List.of(new Line(null, rs("100000"), rs("0"))));
        assertThat(exactly.alerts()).extracting(a -> a.type()).containsExactly(AlertType.NEAR_LIMIT);
    }

    @Test
    void withoutATotalOnlyTheSumsAreGiven() {
        Result r = BudgetCalculator.calculate(null, 0, List.of(new CategoryInput(1L, "Venue", rs("0"))),
                List.of(new Line(1L, rs("500"), rs("100"))));
        assertThat(r.totals().totalBudget()).isNull();
        assertThat(r.totals().unallocated()).isNull();
        assertThat(r.totals().remaining()).isNull();
        assertThat(r.totals().usedPercent()).isNull();
        assertThat(r.totals().budgetPerGuest()).isNull();
        assertThat(r.totals().committedPerGuest()).isNull();
        assertThat(r.totals().committed()).isEqualByComparingTo("500");
        // Nothing allocated: no percentage, but committed money still shows the category as over.
        assertThat(r.alerts()).extracting(a -> a.type())
                .containsExactly(AlertType.NO_TOTAL, AlertType.CATEGORY_OVER);
        assertThat(r.categories().get(0).usedPercent()).isNull();
        assertThat(r.categories().get(0).over()).isTrue();
    }

    @Test
    void aZeroTotalDoesNotDivideByZero() {
        Result r = BudgetCalculator.calculate(rs("0"), 10, List.of(), List.of());
        assertThat(r.totals().usedPercent()).isNull();
        assertThat(r.totals().budgetPerGuest()).isEqualByComparingTo("0");
        assertThat(r.alerts()).isEmpty();
    }

    @Test
    void paidAboveCommittedNeverMakesPendingNegative() {
        Result r = BudgetCalculator.calculate(rs("1000"), null, List.of(),
                List.of(new Line(null, rs("100"), rs("150"))));
        assertThat(r.uncategorised().pending()).isEqualByComparingTo("0");
        assertThat(r.totals().pending()).isEqualByComparingTo("0");
    }

    @Test
    void anEmptyBudgetIsAllZeros() {
        Result r = BudgetCalculator.calculate(rs("50000"), 20, List.of(), List.of());
        assertThat(r.categories()).isEmpty();
        assertThat(r.totals().committed()).isEqualByComparingTo("0");
        assertThat(r.totals().remaining()).isEqualByComparingTo("50000");
        assertThat(r.totals().usedPercent()).isZero();
    }

    @Test
    void splitRoundsDownToHundredsAndTheLastShareTakesTheRest() {
        List<BigDecimal> shares = BudgetCalculator.split(rs("123457"),
                List.of(rs("30"), rs("25"), rs("12"), rs("8"), rs("25")));
        assertThat(shares).extracting(BigDecimal::toPlainString)
                .containsExactly("37000.00", "30800.00", "14800.00", "9800.00", "31057.00");
        assertThat(shares.stream().reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("123457");
    }

    @Test
    void splitScalesPercentagesThatDoNotAddUpTo100() {
        List<BigDecimal> shares = BudgetCalculator.split(rs("10000"), List.of(rs("1"), rs("1")));
        assertThat(shares).extracting(BigDecimal::toPlainString).containsExactly("5000.00", "5000.00");
    }

    @Test
    void splitHandlesEdgeCases() {
        assertThat(BudgetCalculator.split(rs("5000"), List.of())).isEmpty();
        assertThat(BudgetCalculator.split(rs("5000"), List.of(rs("100")))).extracting(BigDecimal::toPlainString)
                .containsExactly("5000.00");
        assertThat(BudgetCalculator.split(rs("0"), List.of(rs("50"), rs("50"))))
                .allSatisfy(s -> assertThat(s).isEqualByComparingTo("0"));
        assertThat(BudgetCalculator.split(rs("99"), List.of(rs("50"), rs("50")))).extracting(BigDecimal::toPlainString)
                .containsExactly("0.00", "99.00");
        assertThatThrownBy(() -> BudgetCalculator.split(rs("-1"), List.of(rs("100"))))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
