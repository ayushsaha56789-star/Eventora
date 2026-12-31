package com.eventora.admin;

import com.eventora.auth.AuthUser;
import com.eventora.catalog.EventCategory;
import com.eventora.catalog.EventCategoryRepository;
import com.eventora.catalog.EventGroup;
import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.common.exception.ApiException;
import com.eventora.common.validation.PlainText;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Event types and service categories. A category in use can be switched off (hidden from the
 * catalogue) but not deleted; its code can't change once created.
 */
@Service
public class AdminCategoryService {

    /** Lower-case letters and digits in groups joined by single hyphens. Also used for icon names. */
    public static final String CODE_PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$";
    private static final String CODE_MESSAGE = "Use lower-case letters, digits and single hyphens.";
    private static final String IN_USE = "This category is in use, so it can't be deleted. Switch it off instead.";
    private static final Sort ORDER = Sort.by("sortOrder", "name", "id");

    private final EventCategoryRepository eventCategories;
    private final VendorCategoryRepository vendorCategories;
    private final JdbcClient jdbc;
    private final ActivityLogService activity;

    public AdminCategoryService(EventCategoryRepository eventCategories, VendorCategoryRepository vendorCategories,
                                JdbcClient jdbc, ActivityLogService activity) {
        this.eventCategories = eventCategories;
        this.vendorCategories = vendorCategories;
        this.jdbc = jdbc;
        this.activity = activity;
    }

    public record EventCategoryRequest(
            @NotBlank @Size(min = 2, max = 40) @Pattern(regexp = CODE_PATTERN, message = CODE_MESSAGE) String code,
            @NotNull EventGroup groupCode,
            @NotBlank @Size(max = 80) @PlainText(lines = false) String name,
            @Size(max = 300) @PlainText String description,
            @NotBlank @Size(max = 40) @Pattern(regexp = CODE_PATTERN, message = CODE_MESSAGE) String icon,
            @NotNull Boolean trending,
            @NotNull @Min(0) @Max(999) Integer sortOrder,
            @NotNull Boolean active) {}

    public record VendorCategoryRequest(
            @NotBlank @Size(min = 2, max = 40) @Pattern(regexp = CODE_PATTERN, message = CODE_MESSAGE) String code,
            @NotBlank @Size(max = 80) @PlainText(lines = false) String name,
            @Size(max = 300) @PlainText String description,
            @NotBlank @Size(max = 40) @Pattern(regexp = CODE_PATTERN, message = CODE_MESSAGE) String icon,
            @NotNull @Min(0) @Max(999) Integer sortOrder,
            @NotNull Boolean active) {}

    /** {@code usage} is the number of events of this type. */
    public record AdminEventCategoryDto(Long id, String code, EventGroup groupCode, String name, String description,
                                        String icon, boolean trending, int sortOrder, boolean active, long usage) {}

    /** {@code usage} is the number of vendors offering this service. */
    public record AdminVendorCategoryDto(Long id, String code, String name, String description, String icon,
                                         int sortOrder, boolean active, long usage) {}

    // ---- Event types ----

    @Transactional(readOnly = true)
    public List<AdminEventCategoryDto> eventCategories() {
        Map<Long, Long> usage = eventUsage();
        return eventCategories.findAll(ORDER).stream().map(c -> toDto(c, usage.getOrDefault(c.getId(), 0L))).toList();
    }

    @Transactional
    public AdminEventCategoryDto createEvent(AuthUser admin, EventCategoryRequest request) {
        if (codeTaken("event_categories", request.code())) {
            throw codeTaken();
        }
        EventCategory category = eventCategories.saveAndFlush(new EventCategory(request.code(), request.groupCode(),
                request.name().strip(), text(request.description()), request.icon(), request.trending(),
                request.sortOrder(), request.active()));
        log(admin, ActivityAction.CATEGORY_CREATED, "events", category.getId(), category.getCode(), category.getName(),
                null);
        return toDto(category, 0);
    }

    @Transactional
    public AdminEventCategoryDto updateEvent(AuthUser admin, Long id, EventCategoryRequest request) {
        EventCategory category = eventCategories.findById(id).orElseThrow(() -> ApiException.notFound("Category"));
        sameCode(category.getCode(), request.code());
        List<String> changes = new ArrayList<>();
        changed(changes, "groupCode", category.getGroup(), request.groupCode());
        changed(changes, "name", category.getName(), request.name().strip());
        changed(changes, "description", category.getDescription(), text(request.description()));
        changed(changes, "icon", category.getIcon(), request.icon());
        changed(changes, "trending", category.isTrending(), request.trending());
        changed(changes, "sortOrder", category.getSortOrder(), request.sortOrder());
        changed(changes, "active", category.isActive(), request.active());
        if (!changes.isEmpty()) {
            category.update(request.groupCode(), request.name().strip(), text(request.description()), request.icon(),
                    request.trending(), request.sortOrder(), request.active());
            eventCategories.saveAndFlush(category);
            log(admin, ActivityAction.CATEGORY_UPDATED, "events", id, category.getCode(), category.getName(), changes);
        }
        return toDto(category, eventUsage(id));
    }

    @Transactional
    public void deleteEvent(AuthUser admin, Long id) {
        EventCategory category = eventCategories.findById(id).orElseThrow(() -> ApiException.notFound("Category"));
        if (eventUsage(id) > 0) {
            throw ApiException.conflict("CATEGORY_IN_USE", IN_USE);
        }
        String code = category.getCode();
        String name = category.getName();
        try {
            // Its suggested services go with it (ON DELETE CASCADE).
            eventCategories.delete(category);
            eventCategories.flush();
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("CATEGORY_IN_USE", IN_USE);
        }
        log(admin, ActivityAction.CATEGORY_DELETED, "events", id, code, name, null);
    }

    // ---- Service categories ----

    @Transactional(readOnly = true)
    public List<AdminVendorCategoryDto> vendorCategories() {
        Map<Long, Long> usage = vendorUsage();
        return vendorCategories.findAll(ORDER).stream().map(c -> toDto(c, usage.getOrDefault(c.getId(), 0L))).toList();
    }

    @Transactional
    public AdminVendorCategoryDto createVendor(AuthUser admin, VendorCategoryRequest request) {
        if (codeTaken("vendor_categories", request.code())) {
            throw codeTaken();
        }
        VendorCategory category = vendorCategories.saveAndFlush(new VendorCategory(request.code(),
                request.name().strip(), text(request.description()), request.icon(), request.sortOrder(),
                request.active()));
        log(admin, ActivityAction.CATEGORY_CREATED, "vendors", category.getId(), category.getCode(), category.getName(),
                null);
        return toDto(category, 0);
    }

    @Transactional
    public AdminVendorCategoryDto updateVendor(AuthUser admin, Long id, VendorCategoryRequest request) {
        VendorCategory category = vendorCategories.findById(id).orElseThrow(() -> ApiException.notFound("Category"));
        sameCode(category.getCode(), request.code());
        List<String> changes = new ArrayList<>();
        changed(changes, "name", category.getName(), request.name().strip());
        changed(changes, "description", category.getDescription(), text(request.description()));
        changed(changes, "icon", category.getIcon(), request.icon());
        changed(changes, "sortOrder", category.getSortOrder(), request.sortOrder());
        changed(changes, "active", category.isActive(), request.active());
        if (!changes.isEmpty()) {
            category.update(request.name().strip(), text(request.description()), request.icon(), request.sortOrder(),
                    request.active());
            vendorCategories.saveAndFlush(category);
            log(admin, ActivityAction.CATEGORY_UPDATED, "vendors", id, category.getCode(), category.getName(), changes);
        }
        return toDto(category, vendorUsage(id));
    }

    /**
     * Deletes a service category no vendor offers. Event types that suggested it stop suggesting it;
     * budget lines and checklist tasks that named it keep their text without the category.
     */
    @Transactional
    public void deleteVendor(AuthUser admin, Long id) {
        VendorCategory category = vendorCategories.findById(id).orElseThrow(() -> ApiException.notFound("Category"));
        if (vendorUsage(id) > 0) {
            throw ApiException.conflict("CATEGORY_IN_USE", IN_USE);
        }
        String code = category.getCode();
        String name = category.getName();
        try {
            jdbc.sql("DELETE FROM event_category_services WHERE vendor_category_id = :id").param("id", id).update();
            vendorCategories.delete(category);
            vendorCategories.flush();
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("CATEGORY_IN_USE", IN_USE);
        }
        log(admin, ActivityAction.CATEGORY_DELETED, "vendors", id, code, name, null);
    }

    // ---- Helpers ----

    private Map<Long, Long> eventUsage() {
        Map<Long, Long> usage = new HashMap<>();
        jdbc.sql("SELECT event_category_id, count(*) AS n FROM events GROUP BY event_category_id")
                .query((rs, n) -> usage.put(rs.getLong("event_category_id"), rs.getLong("n"))).list();
        return usage;
    }

    private long eventUsage(Long id) {
        return jdbc.sql("SELECT count(*) FROM events WHERE event_category_id = :id").param("id", id)
                .query(Long.class).single();
    }

    /** Vendors whose primary category, listed categories or services include it, each counted once. */
    private static final String VENDOR_LINKS = """
            SELECT primary_category_id AS category_id, id AS vendor_id FROM vendor_profiles
            UNION SELECT vendor_category_id, vendor_profile_id FROM vendor_profile_categories
            UNION SELECT vendor_category_id, vendor_profile_id FROM services""";

    private Map<Long, Long> vendorUsage() {
        Map<Long, Long> usage = new HashMap<>();
        jdbc.sql("SELECT category_id, count(*) AS n FROM (" + VENDOR_LINKS + ") links GROUP BY category_id")
                .query((rs, n) -> usage.put(rs.getLong("category_id"), rs.getLong("n"))).list();
        return usage;
    }

    private long vendorUsage(Long id) {
        return jdbc.sql("SELECT count(*) FROM (" + VENDOR_LINKS + ") links WHERE category_id = :id").param("id", id)
                .query(Long.class).single();
    }

    private boolean codeTaken(String table, String code) {
        // The table name is one of two constants above, never input.
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM " + table + " WHERE code = :code)").param("code", code)
                .query(Boolean.class).single();
    }

    private static ApiException codeTaken() {
        return ApiException.conflict("CATEGORY_CODE_TAKEN", "Another category already uses this code.");
    }

    private static void sameCode(String current, String sent) {
        if (!current.equals(sent)) {
            throw ApiException.invalidFields(Map.of("code", "The code can't be changed."));
        }
    }

    private static void changed(List<String> changes, String field, Object before, Object after) {
        if (!Objects.equals(before, after)) {
            changes.add(field);
        }
    }

    private static String text(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private void log(AuthUser admin, ActivityAction action, String kind, Long id, String code, String name,
                     List<String> changes) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("kind", kind);
        details.put("code", code);
        details.put("name", name);
        details.put("changes", changes);
        activity.record(admin, action, ActivityTarget.CATEGORY, id, name, details);
    }

    private static AdminEventCategoryDto toDto(EventCategory c, long usage) {
        return new AdminEventCategoryDto(c.getId(), c.getCode(), c.getGroup(), c.getName(), c.getDescription(),
                c.getIcon(), c.isTrending(), c.getSortOrder(), c.isActive(), usage);
    }

    private static AdminVendorCategoryDto toDto(VendorCategory c, long usage) {
        return new AdminVendorCategoryDto(c.getId(), c.getCode(), c.getName(), c.getDescription(), c.getIcon(),
                c.getSortOrder(), c.isActive(), usage);
    }
}
