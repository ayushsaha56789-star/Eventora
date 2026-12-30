package com.eventora.budget;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The spreadsheet guard on text cells: anything a spreadsheet could run as a formula shows as text. */
class BudgetCsvTest {

    @ParameterizedTest
    @ValueSource(strings = {"=1+1", "+91 tip", "-5", "@SUM(A1)", "\tTab", "\rReturn", "\nLine",
            "\uFF1DHYPERLINK(1)", "\uFF0B1", "\uFF0D1", "\uFF20SUM(A1)"})
    void aCellThatCouldRunAsAFormulaGetsAnApostrophe(String value) {
        assertThat(BudgetCsv.text(value)).isEqualTo("\"'" + value + "\"");
    }

    @ParameterizedTest
    @ValueSource(strings = {"Decor", "a=b", "Tip +10", " =1+1", "\u0938\u091C\u093E\u0935\u091F", "\u20B9 500"})
    void otherTextIsQuotedAsIs(String value) {
        assertThat(BudgetCsv.text(value)).isEqualTo("\"" + value + "\"");
    }

    @Test
    void quotesAreDoubledAndEmptyCellsStayEmpty() {
        assertThat(BudgetCsv.text("=\"x\"")).isEqualTo("\"'=\"\"x\"\"\"");
        assertThat(BudgetCsv.text("say \"hi\"")).isEqualTo("\"say \"\"hi\"\"\"");
        assertThat(BudgetCsv.text("")).isEmpty();
        assertThat(BudgetCsv.text(null)).isEmpty();
    }
}
