package com.eventora.admin;

import com.eventora.auth.AuthUser;
import com.eventora.common.api.PageResponse;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * The admin activity log. {@link #record} joins the transaction of the change it describes, so a
 * change and its log row are saved together or not at all.
 */
@Service
public class ActivityLogService {

    private static final Logger log = LoggerFactory.getLogger(ActivityLogService.class);
    private static final int LABEL_MAX = 254;
    private static final int DETAIL_VALUE_MAX = 500;
    private static final int IP_MAX = 45;

    private final AdminActivityLogRepository logs;
    private final UserRepository users;
    private final JsonMapper jsonMapper;
    private final Clock clock;

    public ActivityLogService(AdminActivityLogRepository logs, UserRepository users, JsonMapper jsonMapper, Clock clock) {
        this.logs = logs;
        this.users = users;
        this.jsonMapper = jsonMapper;
        this.clock = clock;
    }

    public record AdminRef(Long id, String fullName) {
        static AdminRef of(User user) {
            return user == null ? null : new AdminRef(user.getId(), user.getFullName());
        }
    }

    public record ActivityDto(Long id, AdminRef admin, ActivityAction action, ActivityTarget targetType, Long targetId,
                              String targetLabel, Map<String, Object> details, String ipAddress, Instant createdAt) {}

    /**
     * Writes one row. {@code details} is a flat map; null values are left out, text is cut to 500
     * characters, and lists are kept as lists.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(AuthUser admin, ActivityAction action, ActivityTarget targetType, Long targetId,
                       String targetLabel, Map<String, ?> details) {
        logs.save(new AdminActivityLog(users.getReferenceById(admin.id()), action, targetType, targetId,
                cut(targetLabel, LABEL_MAX), toJson(details), clientAddress(), clock.instant()));
    }

    @Transactional(readOnly = true)
    public PageResponse<ActivityDto> list(ActivityAction action, ActivityTarget targetType, int page, int size) {
        List<Specification<AdminActivityLog>> filters = new ArrayList<>();
        if (action != null) {
            filters.add((root, query, cb) -> cb.equal(root.get("action"), action));
        }
        if (targetType != null) {
            filters.add((root, query, cb) -> cb.equal(root.get("targetType"), targetType));
        }
        PageRequest request = PageRequest.of(page, size,
                Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        return PageResponse.of(logs.findAll(Specification.allOf(filters), request), this::toDto);
    }

    /** The latest rows of these kinds about one record, newest first (at most 50). */
    @Transactional(readOnly = true)
    public List<ActivityDto> history(ActivityTarget targetType, Long targetId, Collection<ActivityAction> actions) {
        return logs.findTop50ByTargetTypeAndTargetIdAndActionInOrderByCreatedAtDescIdDesc(targetType, targetId, actions)
                .stream().map(this::toDto).toList();
    }

    private ActivityDto toDto(AdminActivityLog row) {
        return new ActivityDto(row.getId(), AdminRef.of(row.getAdmin()), row.getAction(), row.getTargetType(),
                row.getTargetId(), row.getTargetLabel(), fromJson(row.getDetails()), row.getIpAddress(),
                row.getCreatedAt());
    }

    private String toJson(Map<String, ?> details) {
        if (details == null || details.isEmpty()) {
            return null;
        }
        Map<String, Object> flat = new LinkedHashMap<>();
        details.forEach((key, value) -> {
            if (value instanceof Collection<?> list) {
                flat.put(key, list.stream().map(item -> cut(String.valueOf(item), DETAIL_VALUE_MAX)).toList());
            } else if (value instanceof Number || value instanceof Boolean) {
                flat.put(key, value);
            } else if (value != null) {
                flat.put(key, cut(String.valueOf(value), DETAIL_VALUE_MAX));
            }
        });
        return flat.isEmpty() ? null : jsonMapper.writeValueAsString(flat);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> fromJson(String details) {
        if (details == null) {
            return null;
        }
        try {
            return jsonMapper.readValue(details, LinkedHashMap.class);
        } catch (JacksonException e) {
            log.warn("Activity details that aren't a JSON object: {}", e.getOriginalMessage());
            return null;
        }
    }

    /** The caller's address; behind a proxy this relies on the forwarded-headers setting. */
    private static String clientAddress() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes) {
            HttpServletRequest request = attributes.getRequest();
            return cut(request.getRemoteAddr(), IP_MAX);
        }
        return null;
    }

    static String cut(String value, int max) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max - 1) + "…";
    }
}
