package com.eventora.ai;

import com.eventora.budget.BudgetDtos.ServiceDto;
import com.eventora.budget.BudgetDtos.SuggestionDto;
import com.eventora.budget.BudgetDtos.TotalsDto;
import com.eventora.checklist.TaskPriority;
import com.eventora.vendor.VendorDtos.VendorCardDto;
import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import java.time.Instant;
import java.util.List;

/**
 * The structured answer of a quick tool, as the page shows it and as ai_messages.result_json keeps
 * it. {@code kind} names the shape. Amounts, totals and vendors come from Eventora's own data; the
 * model only writes the words.
 */
public final class AiResults {

    private AiResults() {
    }

    @JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.PROPERTY, property = "kind")
    @JsonSubTypes({
            @JsonSubTypes.Type(value = PlanResult.class, name = "PLAN"),
            @JsonSubTypes.Type(value = BudgetResult.class, name = "BUDGET"),
            @JsonSubTypes.Type(value = VendorsResult.class, name = "VENDORS"),
            @JsonSubTypes.Type(value = ThemesResult.class, name = "THEMES"),
            @JsonSubTypes.Type(value = ChecklistResult.class, name = "CHECKLIST"),
            @JsonSubTypes.Type(value = BudgetExplanation.class, name = "BUDGET_EXPLANATION")})
    public sealed interface AiResult permits PlanResult, BudgetResult, VendorsResult, ThemesResult, ChecklistResult,
            BudgetExplanation {
    }

    /** {@code weeksBefore} is null for a step after the day. */
    public record PlanStep(String title, String detail, Integer weeksBefore, ServiceDto service) {
    }

    public record PlanResult(String summary, List<PlanStep> steps) implements AiResult {
    }

    public record BudgetResult(SuggestionDto suggestion, List<String> notes) implements AiResult {
    }

    public record VendorPick(VendorCardDto vendor, String reason) {
    }

    /** {@code city} and {@code serviceCode} are the search the picks came from. */
    public record VendorsResult(String city, String serviceCode, List<VendorPick> picks) implements AiResult {
    }

    public record Theme(String name, String description, List<String> colours, List<String> ideas) {
    }

    public record ThemesResult(List<Theme> themes) implements AiResult {
    }

    /** {@code daysBefore} is null for a task with no due date (such as one after the day). */
    public record ChecklistItem(String title, String note, Integer daysBefore, TaskPriority priority,
                                ServiceDto service) {
    }

    /** {@code appliedAt} is filled in from ai_messages.applied_at when the answer is read. */
    public record ChecklistResult(List<ChecklistItem> items, Instant appliedAt) implements AiResult {
        ChecklistResult withAppliedAt(Instant at) {
            return new ChecklistResult(items, at);
        }
    }

    public record BudgetExplanation(TotalsDto totals, List<String> points) implements AiResult {
    }
}
