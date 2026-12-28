package com.eventora.budget;

import com.eventora.auth.AuthUser;
import com.eventora.budget.BudgetDtos.BudgetDto;
import com.eventora.budget.BudgetDtos.BudgetPlanRequest;
import com.eventora.budget.BudgetDtos.ExpenseDto;
import com.eventora.budget.BudgetDtos.ExpenseRequest;
import com.eventora.budget.BudgetDtos.PaidByRequest;
import com.eventora.budget.BudgetDtos.SuggestionDto;
import com.eventora.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** An event's budget and expenses. Customers only, like the rest of /api/events (see SecurityConfig). */
@RestController
@RequestMapping("/api/events/{id}")
@RequiredArgsConstructor
@SecurityRequirement(name = "bearer")
@Tag(name = "Budget", description = "An event's budget split, expenses and booking costs")
public class BudgetController {

    private static final MediaType CSV = new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8);

    private final BudgetService budgetService;

    @GetMapping("/budget")
    @Operation(summary = "The budget: categories, totals, alerts, bookings and expenses")
    public ApiResponse<BudgetDto> get(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(budgetService.get(user.id(), id));
    }

    @PutMapping("/budget")
    @Operation(summary = "Replace the total budget and its split into categories")
    public ApiResponse<BudgetDto> replace(AuthUser user, @PathVariable Long id,
                                          @Valid @RequestBody BudgetPlanRequest request) {
        return ApiResponse.ok(budgetService.replacePlan(user.id(), id, request), "Budget saved.");
    }

    @GetMapping("/budget/suggestion")
    @Operation(summary = "A sample split of the total for the event type (nothing is saved)")
    public ApiResponse<SuggestionDto> suggestion(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(budgetService.suggestion(user.id(), id));
    }

    @GetMapping("/budget/export.csv")
    @Operation(summary = "The budget as a CSV file for a spreadsheet")
    public ResponseEntity<byte[]> export(AuthUser user, @PathVariable Long id) {
        BudgetService.Export export = budgetService.export(user.id(), id);
        byte[] body = BudgetCsv.write(export.eventTitle(), export.eventDate(), export.budget());
        return ResponseEntity.ok()
                .contentType(CSV)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("eventora-budget-" + id + ".csv").build().toString())
                .cacheControl(CacheControl.noStore())
                .body(body);
    }

    @GetMapping("/expenses")
    @Operation(summary = "The event's expenses outside Eventora, newest first")
    public ApiResponse<List<ExpenseDto>> expenses(AuthUser user, @PathVariable Long id) {
        return ApiResponse.ok(budgetService.listExpenses(user.id(), id));
    }

    @PostMapping("/expenses")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add an expense")
    public ApiResponse<ExpenseDto> addExpense(AuthUser user, @PathVariable Long id,
                                              @Valid @RequestBody ExpenseRequest request) {
        return ApiResponse.ok(budgetService.addExpense(user.id(), id, request), "Expense added.");
    }

    @PutMapping("/expenses/{expenseId}")
    @Operation(summary = "Replace an expense")
    public ApiResponse<ExpenseDto> updateExpense(AuthUser user, @PathVariable Long id, @PathVariable Long expenseId,
                                                 @Valid @RequestBody ExpenseRequest request) {
        return ApiResponse.ok(budgetService.updateExpense(user.id(), id, expenseId, request), "Expense updated.");
    }

    @PutMapping("/expenses/{expenseId}/paid-by")
    @Operation(summary = "Record which member paid an expense, or clear it with memberId null")
    public ApiResponse<ExpenseDto> setPayer(AuthUser user, @PathVariable Long id, @PathVariable Long expenseId,
                                            @Valid @RequestBody PaidByRequest request) {
        return ApiResponse.ok(budgetService.setPayer(user.id(), id, expenseId, request), "Saved who paid.");
    }

    @DeleteMapping("/expenses/{expenseId}")
    @Operation(summary = "Delete an expense")
    public ApiResponse<Void> deleteExpense(AuthUser user, @PathVariable Long id, @PathVariable Long expenseId) {
        budgetService.deleteExpense(user.id(), id, expenseId);
        return ApiResponse.ok(null, "Expense deleted.");
    }
}
