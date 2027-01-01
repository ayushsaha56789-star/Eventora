package com.eventora.common.exception;

import com.eventora.common.api.ApiErrorResponse;
import com.eventora.common.validation.PlainText;
import com.eventora.common.web.RequestBodyLimitFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Maps every exception raised by a controller to the standard error envelope.
 * Unexpected errors are logged with the request id and never leak internal details.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private static final String CONCURRENT_UPDATE_MESSAGE =
            "Someone else changed this record at the same time. Refresh and try again.";

    /**
     * Database constraints that can be hit by two requests racing past the service checks. Each maps
     * to the same code the service would have returned, so clients see one error either way.
     */
    private static final List<KnownConstraint> KNOWN_CONSTRAINTS = List.of(
            new KnownConstraint("ex_bookings_vendor_slot", "BOOKING_CONFLICT",
                    "The vendor already has a confirmed booking at this time."),
            new KnownConstraint("ux_bookings_open_request", "DUPLICATE_REQUEST",
                    "You already have an open request to this vendor for this event."),
            new KnownConstraint("ux_quotations_one_sent", "CONCURRENT_UPDATE", CONCURRENT_UPDATE_MESSAGE),
            new KnownConstraint("ux_event_members_email", "MEMBER_EXISTS",
                    "This person is already on the event or invited."),
            new KnownConstraint("ux_event_members_user", "MEMBER_EXISTS",
                    "This person is already on the event or invited."),
            new KnownConstraint("ux_shortlist_items_option", "SHORTLIST_DUPLICATE",
                    "That option is already on the shortlist."),
            new KnownConstraint("ux_reviews_booking", "ALREADY_REVIEWED", "This booking already has your review."),
            new KnownConstraint("ux_vendor_media_cover", "CONCURRENT_UPDATE", CONCURRENT_UPDATE_MESSAGE),
            new KnownConstraint("ux_event_categories_code", "CATEGORY_CODE_TAKEN",
                    "Another category already uses this code."),
            new KnownConstraint("ux_vendor_categories_code", "CATEGORY_CODE_TAKEN",
                    "Another category already uses this code."),
            new KnownConstraint("ux_review_reports_reporter", "ALREADY_REPORTED",
                    "You have already reported this review. An admin will look at it."));

    /**
     * The constraint a PostgreSQL error names, as in {@code violates unique constraint "ux_x"}. The
     * first one is the error's own: the row's values only come after it, in its detail.
     */
    private static final Pattern CONSTRAINT_NAME = Pattern.compile("constraint \"([^\"]+)\"");

    /** PostgreSQL's SQLSTATE for an exclusion constraint violation. Only bookings use one. */
    private static final String EXCLUSION_VIOLATION = "23P01";

    private record KnownConstraint(String name, String code, String message) {
    }

    @ExceptionHandler(ApiException.class)
    ResponseEntity<ApiErrorResponse> handleApi(ApiException ex, HttpServletRequest request) {
        return respond(ex.getStatus(), ex.getCode(), ex.getMessage(), ex.getFields(), request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiErrorResponse> handleBodyValidation(MethodArgumentNotValidException ex, HttpServletRequest request) {
        FieldMessages fields = new FieldMessages();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            fields.add(error.getField(), error.getDefaultMessage(), isPlainText(error.getCodes()));
        }
        ex.getBindingResult().getGlobalErrors()
                .forEach(error -> fields.add(error.getObjectName(), error.getDefaultMessage(), false));
        return validationFailed(fields.messages, request);
    }

    @ExceptionHandler(HandlerMethodValidationException.class)
    ResponseEntity<ApiErrorResponse> handleParameterValidation(HandlerMethodValidationException ex, HttpServletRequest request) {
        FieldMessages fields = new FieldMessages();
        ex.getParameterValidationResults().forEach(result -> {
            String name = result.getMethodParameter().getParameterName();
            result.getResolvableErrors()
                    .forEach(error -> fields.add(name, error.getDefaultMessage(), isPlainText(error.getCodes())));
        });
        return validationFailed(fields.messages, request);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<ApiErrorResponse> handleConstraintViolation(ConstraintViolationException ex, HttpServletRequest request) {
        FieldMessages fields = new FieldMessages();
        ex.getConstraintViolations().forEach(violation -> {
            String path = violation.getPropertyPath().toString();
            String name = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1) : path;
            boolean plainText = violation.getConstraintDescriptor().getAnnotation().annotationType() == PlainText.class;
            fields.add(name, violation.getMessage(), plainText);
        });
        return validationFailed(fields.messages, request);
    }

    /**
     * A body that could not be read. A body sent without a length that went past the limit while it
     * was read (common/web/RequestBodyLimitFilter) is 413, as when the length is declared; the rest
     * of it is not read, so the connection is closed.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ApiErrorResponse> handleUnreadable(HttpMessageNotReadableException ex, HttpServletRequest request) {
        for (Throwable t = ex; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof RequestBodyLimitFilter.BodyTooLargeException) {
                return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                        .header(HttpHeaders.CONNECTION, "close")
                        .body(ApiErrorResponse.of("PAYLOAD_TOO_LARGE", RequestBodyLimitFilter.TOO_LARGE_MESSAGE,
                                Map.of(), request.getRequestURI()));
            }
        }
        return respond(HttpStatus.BAD_REQUEST, "MALFORMED_REQUEST",
                "The request body is missing or is not valid JSON for this endpoint.", Map.of(), request);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<ApiErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        return validationFailed(Map.of(ex.getName(), "Invalid value."), request);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    ResponseEntity<ApiErrorResponse> handleMissingParameter(MissingServletRequestParameterException ex, HttpServletRequest request) {
        return validationFailed(Map.of(ex.getParameterName(), "This parameter is required."), request);
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    ResponseEntity<ApiErrorResponse> handleMissingPart(MissingServletRequestPartException ex, HttpServletRequest request) {
        return validationFailed(Map.of(ex.getRequestPartName(), "Choose a file to upload."), request);
    }

    /** Uploads over spring.servlet.multipart.max-file-size (5 MB, the photo limit). */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ApiErrorResponse> handleUploadSize(MaxUploadSizeExceededException ex, HttpServletRequest request) {
        return respond(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE",
                "That file is too big. Photos can be up to 5 MB.", Map.of(), request);
    }

    /** A multipart body that can't be read (cut off, or not really multipart). */
    @ExceptionHandler(MultipartException.class)
    ResponseEntity<ApiErrorResponse> handleMultipart(MultipartException ex, HttpServletRequest request) {
        return respond(HttpStatus.BAD_REQUEST, "MALFORMED_REQUEST",
                "The upload could not be read. Try again.", Map.of(), request);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ResponseEntity<ApiErrorResponse> handleNoResource(NoResourceFoundException ex, HttpServletRequest request) {
        return respond(HttpStatus.NOT_FOUND, "NOT_FOUND", "No endpoint matches this path.", Map.of(), request);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<ApiErrorResponse> handleMethod(HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        return respond(HttpStatus.METHOD_NOT_ALLOWED, "METHOD_NOT_ALLOWED",
                "This HTTP method is not supported here.", Map.of(), request);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<ApiErrorResponse> handleMediaType(HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
        return respond(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_MEDIA_TYPE",
                "Send the request body as application/json.", Map.of(), request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<ApiErrorResponse> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        return respond(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to do this.", Map.of(), request);
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ResponseEntity<ApiErrorResponse> handleOptimisticLock(ObjectOptimisticLockingFailureException ex, HttpServletRequest request) {
        return respond(HttpStatus.CONFLICT, "CONCURRENT_UPDATE", CONCURRENT_UPDATE_MESSAGE, Map.of(), request);
    }

    /**
     * Logs only which constraint failed and the SQLSTATE: the database's message can quote the row
     * (an email address, a phone number), which must not end up in the logs.
     */
    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<ApiErrorResponse> handleDataIntegrity(DataIntegrityViolationException ex, HttpServletRequest request) {
        String constraint = constraintName(ex.getMostSpecificCause().getMessage());
        String state = sqlState(ex);
        log.warn("Data integrity violation on {}: constraint {}, SQLSTATE {}", request.getRequestURI(), constraint, state);
        for (KnownConstraint known : KNOWN_CONSTRAINTS) {
            if (known.name().equals(constraint)) {
                return respond(HttpStatus.CONFLICT, known.code(), known.message(), Map.of(), request);
            }
        }
        if (EXCLUSION_VIOLATION.equals(state)) {
            return respond(HttpStatus.CONFLICT, "BOOKING_CONFLICT", KNOWN_CONSTRAINTS.getFirst().message(), Map.of(), request);
        }
        return respond(HttpStatus.CONFLICT, "DATA_CONFLICT",
                "The change conflicts with existing data.", Map.of(), request);
    }

    /** The first constraint named in a database message, or null (a NOT NULL violation names none). */
    static String constraintName(String message) {
        if (message == null) {
            return null;
        }
        Matcher matcher = CONSTRAINT_NAME.matcher(message);
        return matcher.find() ? matcher.group(1) : null;
    }

    /** The SQLSTATE of the first {@link SQLException} in the cause chain, if any. */
    private static String sqlState(Throwable ex) {
        for (Throwable t = ex; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof SQLException sql && sql.getSQLState() != null) {
                return sql.getSQLState();
            }
        }
        return null;
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiErrorResponse> handleUnexpected(Exception ex, HttpServletRequest request) {
        log.error("Unexpected error on {} {}", request.getMethod(), request.getRequestURI(), ex);
        return respond(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                "Something went wrong on our side. Please try again.", Map.of(), request);
    }

    /** Whether an error's codes name the {@link PlainText} rule (Spring lists the bare name last). */
    private static boolean isPlainText(String[] codes) {
        return codes != null && Arrays.asList(codes).contains(PlainText.class.getSimpleName());
    }

    /**
     * One message per field. The validator reports a field's broken rules in no fixed order, so when a
     * field breaks a specific rule (one line, too long) as well as {@link PlainText}, the specific message
     * is kept: it says what to change, and the answer no longer depends on that order.
     */
    static final class FieldMessages {
        final Map<String, String> messages = new LinkedHashMap<>();
        private final Set<String> onlyPlainText = new HashSet<>();

        void add(String field, String message, boolean plainText) {
            if (!messages.containsKey(field)) {
                messages.put(field, message);
                if (plainText) {
                    onlyPlainText.add(field);
                }
            } else if (!plainText && onlyPlainText.remove(field)) {
                messages.put(field, message);
            }
        }
    }

    private ResponseEntity<ApiErrorResponse> validationFailed(Map<String, String> fields, HttpServletRequest request) {
        return respond(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Some fields are invalid.", fields, request);
    }

    private ResponseEntity<ApiErrorResponse> respond(HttpStatus status, String code, String message,
                                                     Map<String, String> fields, HttpServletRequest request) {
        return ResponseEntity.status(status).body(ApiErrorResponse.of(code, message, fields, request.getRequestURI()));
    }
}
