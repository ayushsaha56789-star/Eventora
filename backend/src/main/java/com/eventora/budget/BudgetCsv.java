package com.eventora.budget;

import com.eventora.budget.BudgetDtos.BookingLineDto;
import com.eventora.budget.BudgetDtos.BudgetDto;
import com.eventora.budget.BudgetDtos.CategoryDto;
import com.eventora.budget.BudgetDtos.ExpenseDto;
import com.eventora.budget.BudgetDtos.TotalsDto;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

/**
 * The budget as a CSV file for a spreadsheet (RFC 4180: comma separated, CRLF line ends, every text
 * cell in quotes). It starts with a UTF-8 byte order mark so Excel reads the rupee sign and Hindi
 * names correctly.
 *
 * <p>Text typed by users (category names, expense titles, notes, vendor names) could start with
 * {@code = + - @}, their full-width forms (U+FF1D, U+FF0B, U+FF0D, U+FF20), a tab or a line break,
 * which a spreadsheet could run as a formula. Such cells get a leading apostrophe, so they show as
 * plain text.
 */
public final class BudgetCsv {

    private static final String BOM = "﻿";
    private static final String CRLF = "\r\n";
    /** First characters that make a spreadsheet read a cell as a formula, full-width forms included. */
    private static final String FORMULA_STARTS = "=+-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20";

    private BudgetCsv() {
    }

    public static byte[] write(String eventTitle, LocalDate eventDate, BudgetDto budget) {
        StringBuilder out = new StringBuilder(BOM);
        TotalsDto t = budget.totals();
        row(out, text("Eventora budget"), text(eventTitle));
        row(out, text("Event date"), text(eventDate == null ? null : eventDate.toString()));
        row(out, text("Total budget"), amount(t.totalBudget()));
        row(out, text("Guests"), t.guestCount() == null ? "" : t.guestCount().toString());
        row(out);

        row(out, text("Category"), text("Service"), text("Allocated"), text("Committed"), text("Paid"),
                text("Pending"), text("Remaining"), text("Used %"));
        for (CategoryDto c : budget.categories()) {
            category(out, c.name(), c);
        }
        category(out, "Uncategorised", budget.uncategorised());
        row(out, text("Total"), "", amount(t.allocated()), amount(t.committed()), amount(t.paid()),
                amount(t.pending()), amount(t.remaining()), t.usedPercent() == null ? "" : t.usedPercent().toString());
        row(out, text("Open estimates (not committed)"), "", "", amount(t.openEstimates()));
        row(out);

        Map<Long, String> names = new HashMap<>();
        budget.categories().forEach(c -> names.put(c.id(), c.name()));
        row(out, text("Bookings"));
        row(out, text("Vendor"), text("Service"), text("Status"), text("Category"), text("Committed"), text("Paid"),
                text("Estimate"), text("Demo data"));
        for (BookingLineDto b : budget.bookings()) {
            row(out, text(b.vendorName()), text(b.service() == null ? null : b.service().name()),
                    text(b.status().name()), text(names.get(b.categoryId())), amount(b.committed()), amount(b.paid()),
                    amount(b.estimate()), text(b.demo() ? "Yes" : "No"));
        }
        row(out);

        row(out, text("Expenses"));
        row(out, text("Title"), text("Category"), text("Amount"), text("Paid"), text("Pending"), text("Due date"),
                text("Note"));
        for (ExpenseDto e : budget.expenses()) {
            row(out, text(e.title()), text(e.categoryName()), amount(e.amount()), amount(e.paidAmount()),
                    amount(e.pending()), text(e.dueDate() == null ? null : e.dueDate().toString()), text(e.note()));
        }
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void category(StringBuilder out, String name, CategoryDto c) {
        row(out, text(name), text(c.service() == null ? null : c.service().name()), amount(c.allocated()),
                amount(c.committed()), amount(c.paid()), amount(c.pending()), amount(c.remaining()),
                c.usedPercent() == null ? "" : c.usedPercent().toString());
    }

    private static void row(StringBuilder out, String... cells) {
        out.append(String.join(",", Arrays.asList(cells))).append(CRLF);
    }

    /** A number is written as is (it can be negative), never quoted. */
    static String amount(BigDecimal value) {
        return value == null ? "" : value.toPlainString();
    }

    /** A quoted text cell, made safe for spreadsheets. */
    static String text(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        String safe = FORMULA_STARTS.indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }
}
