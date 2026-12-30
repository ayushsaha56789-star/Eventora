package com.eventora.budget;

import com.eventora.booking.Booking;
import com.eventora.booking.BookingStatus;
import com.eventora.budget.BudgetCalculator.CategoryInput;
import com.eventora.budget.BudgetCalculator.CategoryResult;
import com.eventora.budget.BudgetCalculator.Line;
import com.eventora.budget.BudgetCalculator.Result;
import com.eventora.budget.BudgetDtos.AlertDto;
import com.eventora.budget.BudgetDtos.BookingLineDto;
import com.eventora.budget.BudgetDtos.BudgetDto;
import com.eventora.budget.BudgetDtos.BudgetPlanRequest;
import com.eventora.budget.BudgetDtos.CategoryDto;
import com.eventora.budget.BudgetDtos.CategoryRequest;
import com.eventora.budget.BudgetDtos.EstimateKind;
import com.eventora.budget.BudgetDtos.ExpenseDto;
import com.eventora.budget.BudgetDtos.ExpensePayerDto;
import com.eventora.budget.BudgetDtos.ExpenseRequest;
import com.eventora.budget.BudgetDtos.PaidByRequest;
import com.eventora.budget.BudgetDtos.ServiceDto;
import com.eventora.budget.BudgetDtos.SuggestionDto;
import com.eventora.budget.BudgetDtos.SuggestionRowDto;
import com.eventora.budget.BudgetDtos.TotalsDto;
import com.eventora.catalog.SuggestedService;
import com.eventora.catalog.SuggestedServiceRepository;
import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.common.exception.ApiException;
import com.eventora.event.Event;
import com.eventora.event.EventAccess;
import com.eventora.event.EventMember;
import com.eventora.event.EventMemberRepository;
import com.eventora.event.MemberStatus;
import com.eventora.quotation.Quotation;
import com.eventora.quotation.QuotationRepository;
import com.eventora.quotation.QuotationStatus;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * An event's budget: the total (on the event), its split into categories, costs outside Eventora
 * (expenses) and the event's bookings. Members read it; OWNER and EDITOR change it while the event
 * is open. The money is added up by {@link BudgetCalculator}.
 *
 * <p>How a booking counts: once agreed (accepted, confirmed or completed) it commits the agreed
 * amount, or what was paid if that is more. Before that, and after it is rejected or cancelled, it
 * commits only what was paid and not refunded. Its category is the budget category tracking its
 * service type: the package's service if it has one, else the vendor's main service.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class BudgetService {

    public static final int MAX_CATEGORIES = 30;
    public static final int MAX_EXPENSES = 500;

    /** A name no request can hold (control characters are refused), used for a moment while renaming. */
    private static final String PLACEHOLDER_PREFIX = "\u0001renaming-";

    private static final Set<BookingStatus> AGREED = EnumSet.of(BookingStatus.ACCEPTED, BookingStatus.CONFIRMED,
            BookingStatus.COMPLETED);
    private static final Set<BookingStatus> DISCUSSING = EnumSet.of(BookingStatus.REQUESTED,
            BookingStatus.QUOTATION_SENT);

    private final EventAccess access;
    private final BudgetCategoryRepository categories;
    private final ExpenseRepository expenses;
    private final BudgetBookingRepository bookings;
    private final QuotationRepository quotations;
    private final SuggestedServiceRepository suggestedServices;
    private final VendorCategoryRepository vendorCategories;
    private final EventMemberRepository members;

    // ------------------------------------------------------------------ budget

    @Transactional(readOnly = true)
    public BudgetDto get(Long userId, Long eventId) {
        return build(access.member(userId, eventId), userId);
    }

    /** Replaces the total and the category list in one go (see {@link BudgetPlanRequest}). */
    public BudgetDto replacePlan(Long userId, Long eventId, BudgetPlanRequest request) {
        EventMember editor = access.editor(userId, eventId);
        Event event = editor.getEvent();
        List<BudgetCategory> existing = categories.findByEventIdOrderBySortOrderAscIdAsc(eventId);
        Map<Long, BudgetCategory> byId = existing.stream()
                .collect(Collectors.toMap(BudgetCategory::getId, Function.identity()));
        Map<String, VendorCategory> services = vendorCategories.findAllByActiveTrueOrderBySortOrderAsc().stream()
                .collect(Collectors.toMap(VendorCategory::getCode, Function.identity()));

        // Check the whole list first, so nothing changes if any row is wrong.
        Map<String, String> errors = new LinkedHashMap<>();
        Set<String> names = new HashSet<>();
        Set<String> serviceCodes = new HashSet<>();
        Set<Long> keptIds = new HashSet<>();
        List<CategoryRequest> rows = request.categories();
        for (int i = 0; i < rows.size(); i++) {
            CategoryRequest row = rows.get(i);
            String at = "categories[" + i + "].";
            if (row.id() != null && (!byId.containsKey(row.id()) || !keptIds.add(row.id()))) {
                errors.put(at + "id", "This category is not part of the event's budget.");
            }
            if (row.name().chars().anyMatch(Character::isISOControl)) {
                errors.put(at + "name", "Use letters, numbers and punctuation only.");
            } else if (!names.add(row.name().strip().toLowerCase(Locale.ROOT))) {
                errors.put(at + "name", "Each category needs a different name.");
            }
            String code = blankToNull(row.serviceCode());
            if (code != null && !services.containsKey(code)) {
                errors.put(at + "serviceCode", "Unknown service type.");
            } else if (code != null && !serviceCodes.add(code)) {
                errors.put(at + "serviceCode", "Only one category can track a service type.");
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }

        // Removed categories: their expenses become uncategorised.
        List<BudgetCategory> removed = existing.stream().filter(c -> !keptIds.contains(c.getId())).toList();
        if (!removed.isEmpty()) {
            Set<Long> removedIds = removed.stream().map(BudgetCategory::getId).collect(Collectors.toSet());
            for (Expense e : expenses.findByEventIdOrderByCreatedAtDescIdDesc(eventId)) {
                if (e.getCategory() != null && removedIds.contains(e.getCategory().getId())) {
                    e.setCategory(null);
                }
            }
            categories.deleteAll(removed);
            categories.flush();
        }
        // Names and service types are unique per event, so clear the ones that change first
        // (two categories may swap names).
        boolean cleared = false;
        for (CategoryRequest row : rows) {
            if (row.id() == null) {
                continue;
            }
            BudgetCategory c = byId.get(row.id());
            if (!c.getName().equalsIgnoreCase(row.name().strip())
                    || !Objects.equals(codeOf(c.getVendorCategory()), blankToNull(row.serviceCode()))) {
                c.setName(PLACEHOLDER_PREFIX + c.getId());
                c.setVendorCategory(null);
                cleared = true;
            }
        }
        if (cleared) {
            categories.flush();
        }
        List<BudgetCategory> result = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            CategoryRequest row = rows.get(i);
            BudgetCategory c = row.id() == null ? new BudgetCategory(event, row.name().strip()) : byId.get(row.id());
            c.setName(row.name().strip());
            String code = blankToNull(row.serviceCode());
            c.setVendorCategory(code == null ? null : services.get(code));
            c.setAllocatedAmount(BudgetCalculator.money(row.allocated()));
            c.setSortOrder(i);
            result.add(c);
        }
        categories.saveAll(result);
        event.setTotalBudget(request.totalBudget() == null ? null : BudgetCalculator.money(request.totalBudget()));
        categories.flush();
        return build(editor, userId);
    }

    /**
     * A sample split of the total for the event type, from the catalogue's usual shares. Nothing
     * is saved: the planner can adjust it and save it with {@link #replacePlan}.
     */
    @Transactional(readOnly = true)
    public SuggestionDto suggestion(Long userId, Long eventId) {
        Event event = access.member(userId, eventId).getEvent();
        List<SuggestedService> suggested = suggestedServices
                .findAllByEventCategoryIdOrderBySortOrderAsc(event.getEventCategory().getId());
        BigDecimal total = event.getTotalBudget();
        List<BigDecimal> amounts = total == null ? null
                : BudgetCalculator.split(total, suggested.stream().map(SuggestedService::getDefaultBudgetPercent).toList());
        List<SuggestionRowDto> rows = new ArrayList<>();
        for (int i = 0; i < suggested.size(); i++) {
            SuggestedService s = suggested.get(i);
            rows.add(new SuggestionRowDto(s.getVendorCategory().getName(), service(s.getVendorCategory()),
                    s.getDefaultBudgetPercent(), amounts == null ? null : amounts.get(i), s.isEssential()));
        }
        return new SuggestionDto(total == null ? null : BudgetCalculator.money(total), true, rows);
    }

    @Transactional(readOnly = true)
    public Export export(Long userId, Long eventId) {
        EventMember member = access.member(userId, eventId);
        return new Export(member.getEvent().getTitle(), member.getEvent().getEventDate(), build(member, userId));
    }

    /** What the CSV export needs. */
    public record Export(String eventTitle, java.time.LocalDate eventDate, BudgetDto budget) {
    }

    // ------------------------------------------------------------------ expenses

    @Transactional(readOnly = true)
    public List<ExpenseDto> listExpenses(Long userId, Long eventId) {
        access.member(userId, eventId);
        return expenses.findByEventIdOrderByCreatedAtDescIdDesc(eventId).stream().map(BudgetService::expense).toList();
    }

    public ExpenseDto addExpense(Long userId, Long eventId, ExpenseRequest request) {
        EventMember editor = access.editor(userId, eventId);
        access.lock(editor.getEvent()); // so parallel adds can't all pass the count together
        if (expenses.countByEventId(eventId) >= MAX_EXPENSES) {
            throw ApiException.conflict("EXPENSES_LIMIT", "An event can have up to " + MAX_EXPENSES + " expenses.");
        }
        Expense e = new Expense(editor.getEvent(), editor.getUser());
        apply(e, eventId, request);
        return expense(expenses.saveAndFlush(e));
    }

    public ExpenseDto updateExpense(Long userId, Long eventId, Long expenseId, ExpenseRequest request) {
        access.editor(userId, eventId);
        Expense e = expenses.findByIdAndEventId(expenseId, eventId).orElseThrow(() -> ApiException.notFound("Expense"));
        apply(e, eventId, request);
        return expense(expenses.saveAndFlush(e));
    }

    /**
     * Records which member paid an expense, or clears it ({@code memberId} null). The payer must
     * have joined the event; their name is kept with the expense, so it stays after they leave.
     */
    public ExpenseDto setPayer(Long userId, Long eventId, Long expenseId, PaidByRequest request) {
        access.editor(userId, eventId);
        Expense e = expenses.findByIdAndEventId(expenseId, eventId).orElseThrow(() -> ApiException.notFound("Expense"));
        if (request.memberId() == null) {
            e.setPaidByMemberId(null);
            e.setPaidByName(null);
        } else {
            EventMember payer = members.findById(request.memberId())
                    .filter(m -> m.getEvent().getId().equals(eventId) && m.getStatus() == MemberStatus.ACCEPTED
                            && m.getUser() != null)
                    .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "PAYER_NOT_MEMBER",
                            "Only people who joined the event can be recorded as the payer."));
            e.setPaidByMemberId(payer.getId());
            e.setPaidByName(payer.getUser().getFullName());
        }
        return expense(expenses.saveAndFlush(e));
    }

    public void deleteExpense(Long userId, Long eventId, Long expenseId) {
        access.editor(userId, eventId);
        Expense e = expenses.findByIdAndEventId(expenseId, eventId).orElseThrow(() -> ApiException.notFound("Expense"));
        expenses.delete(e);
    }

    private void apply(Expense e, Long eventId, ExpenseRequest request) {
        BigDecimal amount = BudgetCalculator.money(request.amount());
        BigDecimal paid = BudgetCalculator.money(request.paidAmount());
        Map<String, String> errors = new LinkedHashMap<>();
        if (paid.compareTo(amount) > 0) {
            errors.put("paidAmount", "Paid can't be more than the amount.");
        }
        BudgetCategory category = null;
        if (request.categoryId() != null) {
            category = categories.findByIdAndEventId(request.categoryId(), eventId).orElse(null);
            if (category == null) {
                errors.put("categoryId", "Choose one of this event's budget categories.");
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        e.setTitle(request.title().strip());
        e.setAmount(amount);
        e.setPaidAmount(paid);
        e.setDueDate(request.dueDate());
        e.setNote(blankToNull(request.note()));
        e.setCategory(category);
    }

    // ------------------------------------------------------------------ building the summary

    private BudgetDto build(EventMember member, Long userId) {
        Event event = member.getEvent();
        Long eventId = event.getId();
        List<BudgetCategory> cats = categories.findByEventIdOrderBySortOrderAscIdAsc(eventId);
        List<Expense> exps = expenses.findByEventIdOrderByCreatedAtDescIdDesc(eventId);
        List<Booking> bks = bookings.findForBudget(eventId).stream().filter(BudgetService::shown).toList();

        Map<Long, Long> categoryOfService = new HashMap<>();
        for (BudgetCategory c : cats) {
            if (c.getVendorCategory() != null) {
                categoryOfService.put(c.getVendorCategory().getId(), c.getId());
            }
        }
        Map<Long, BigDecimal> quotes = openQuotes(bks);
        List<Line> lines = new ArrayList<>();
        Map<Long, Integer> bookingCounts = new HashMap<>();
        Map<Long, Integer> expenseCounts = new HashMap<>();
        List<BookingLineDto> bookingLines = new ArrayList<>();
        BigDecimal openEstimates = BudgetCalculator.money(BigDecimal.ZERO);
        for (Booking b : bks) {
            VendorCategory service = serviceOf(b);
            Long categoryId = categoryOfService.get(service.getId());
            BigDecimal paid = netPaid(b);
            BigDecimal committed = committed(b, paid);
            lines.add(new Line(categoryId, committed, paid));
            bookingCounts.merge(categoryId, 1, Integer::sum);

            BigDecimal estimate = null;
            EstimateKind kind = null;
            if (DISCUSSING.contains(b.getStatus())) {
                if (quotes.containsKey(b.getId())) {
                    estimate = quotes.get(b.getId());
                    kind = EstimateKind.QUOTE;
                } else if (b.getEstimatedAmount() != null) {
                    estimate = BudgetCalculator.money(b.getEstimatedAmount());
                    kind = EstimateKind.PACKAGE;
                }
                if (estimate != null) {
                    openEstimates = openEstimates.add(estimate);
                }
            }
            boolean mine = b.getCustomer().getId().equals(userId);
            bookingLines.add(new BookingLineDto(mine ? b.getId() : null, mine ? b.getBookingRef() : null,
                    b.getVendorProfile().getBusinessName(), b.getVendorProfile().getSlug(), service(service),
                    b.getStatus(), categoryId, committed, paid, estimate, kind, b.isDemo()));
        }
        for (Expense e : exps) {
            Long categoryId = e.getCategory() == null ? null : e.getCategory().getId();
            lines.add(new Line(categoryId, e.getAmount(), e.getPaidAmount()));
            expenseCounts.merge(categoryId, 1, Integer::sum);
        }

        List<CategoryInput> inputs = cats.stream()
                .map(c -> new CategoryInput(c.getId(), c.getName(), c.getAllocatedAmount())).toList();
        Result r = BudgetCalculator.calculate(event.getTotalBudget(), event.getGuestCount(), inputs, lines);

        List<CategoryDto> categoryDtos = new ArrayList<>();
        for (int i = 0; i < cats.size(); i++) {
            BudgetCategory c = cats.get(i);
            categoryDtos.add(category(r.categories().get(i), c.getVendorCategory() == null ? null
                    : service(c.getVendorCategory()), bookingCounts, expenseCounts));
        }
        var t = r.totals();
        TotalsDto totals = new TotalsDto(t.totalBudget(), t.allocated(), t.unallocated(), t.committed(), t.paid(),
                t.pending(), t.remaining(), t.usedPercent(), t.guestCount(), t.budgetPerGuest(),
                t.committedPerGuest(), openEstimates);
        List<AlertDto> alerts = r.alerts().stream().map(a -> new AlertDto(a.type(), a.categoryId(), a.amount()))
                .toList();
        return new BudgetDto(eventId, EventAccess.canEdit(member), categoryDtos,
                category(r.uncategorised(), null, bookingCounts, expenseCounts), totals, alerts, bookingLines,
                exps.stream().map(BudgetService::expense).toList());
    }

    /** Open bookings, agreed ones, and any other booking that still holds money. */
    private static boolean shown(Booking b) {
        return b.getStatus().isOpen() || b.getStatus() == BookingStatus.COMPLETED || netPaid(b).signum() != 0;
    }

    private Map<Long, BigDecimal> openQuotes(List<Booking> bks) {
        List<Long> ids = bks.stream().filter(b -> b.getStatus() == BookingStatus.QUOTATION_SENT).map(Booking::getId)
                .toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, Quotation> latest = new HashMap<>();
        for (Quotation q : quotations.findByBookingIdInAndStatus(ids, QuotationStatus.SENT)) {
            latest.merge(q.getBooking().getId(), q, (a, b) -> a.getVersionNo() >= b.getVersionNo() ? a : b);
        }
        Map<Long, BigDecimal> amounts = new HashMap<>();
        latest.forEach((id, q) -> amounts.put(id, BudgetCalculator.money(q.getAmount())));
        return amounts;
    }

    static VendorCategory serviceOf(Booking b) {
        if (b.getServicePackage() != null && b.getServicePackage().getService() != null
                && b.getServicePackage().getService().getVendorCategory() != null) {
            return b.getServicePackage().getService().getVendorCategory();
        }
        return b.getVendorProfile().getPrimaryCategory();
    }

    static BigDecimal netPaid(Booking b) {
        return BudgetCalculator.money(b.getAmountPaid()).subtract(BudgetCalculator.money(b.getAmountRefunded()));
    }

    static BigDecimal committed(Booking b, BigDecimal netPaid) {
        if (AGREED.contains(b.getStatus()) && b.getAgreedAmount() != null) {
            BigDecimal agreed = BudgetCalculator.money(b.getAgreedAmount());
            return agreed.max(netPaid);
        }
        return netPaid.max(BudgetCalculator.money(BigDecimal.ZERO));
    }

    private static CategoryDto category(CategoryResult r, ServiceDto service, Map<Long, Integer> bookingCounts,
                                        Map<Long, Integer> expenseCounts) {
        return new CategoryDto(r.id(), r.name(), service, r.allocated(), r.committed(), r.paid(), r.pending(),
                r.remaining(), r.usedPercent(), r.over(), bookingCounts.getOrDefault(r.id(), 0),
                expenseCounts.getOrDefault(r.id(), 0));
    }

    private static ExpenseDto expense(Expense e) {
        return new ExpenseDto(e.getId(), e.getTitle(), e.getAmount(), e.getPaidAmount(),
                e.getAmount().subtract(e.getPaidAmount()), e.getDueDate(), e.getNote(),
                e.getCategory() == null ? null : e.getCategory().getId(),
                e.getCategory() == null ? null : e.getCategory().getName(), e.getCreatedAt(), e.getUpdatedAt(),
                e.getPaidByMemberId() == null ? null : new ExpensePayerDto(e.getPaidByMemberId(), e.getPaidByName()));
    }

    private static ServiceDto service(VendorCategory c) {
        return new ServiceDto(c.getCode(), c.getName(), c.getIcon());
    }

    private static String codeOf(VendorCategory c) {
        return c == null ? null : c.getCode();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
