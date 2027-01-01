package com.eventora.common.exception;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.common.api.ApiErrorResponse;
import java.sql.SQLException;
import java.util.HashMap;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.core.MethodParameter;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.validation.FieldError;
import org.springframework.validation.MapBindingResult;
import org.springframework.web.bind.MethodArgumentNotValidException;

/** Database constraint violations reach clients as the same codes the services use. */
@ExtendWith(OutputCaptureExtension.class)
class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/bookings/1/confirm");

    private static DataIntegrityViolationException violation(String message, String sqlState) {
        return new DataIntegrityViolationException("could not execute statement",
                new SQLException(message, sqlState));
    }

    private String codeFor(DataIntegrityViolationException ex) {
        ResponseEntity<ApiErrorResponse> response = handler.handleDataIntegrity(ex, request);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        return response.getBody().error().code();
    }

    @Test
    void knownConstraintsMapToTheirCodes() {
        assertThat(codeFor(violation("ERROR: conflicting key value violates exclusion constraint "
                + "\"ex_bookings_vendor_slot\"", "23P01"))).isEqualTo("BOOKING_CONFLICT");
        assertThat(codeFor(violation("ERROR: duplicate key value violates unique constraint "
                + "\"ux_bookings_open_request\"", "23505"))).isEqualTo("DUPLICATE_REQUEST");
        assertThat(codeFor(violation("ERROR: duplicate key value violates unique constraint "
                + "\"ux_quotations_one_sent\"", "23505"))).isEqualTo("CONCURRENT_UPDATE");
    }

    @Test
    void anUnnamedExclusionViolationIsStillABookingConflict() {
        assertThat(codeFor(violation("exclusion violation", "23P01"))).isEqualTo("BOOKING_CONFLICT");
    }

    @Test
    void anythingElseIsAGenericConflictThatLeaksNoDetail() {
        ResponseEntity<ApiErrorResponse> response = handler.handleDataIntegrity(
                violation("ERROR: duplicate key value violates unique constraint \"ux_users_email\" "
                        + "Detail: Key (email)=(someone@example.com) already exists.", "23505"), request);
        assertThat(response.getBody().error().code()).isEqualTo("DATA_CONFLICT");
        assertThat(response.getBody().error().message()).doesNotContain("someone@example.com", "ux_users_email");
        // A partial name must not match a longer constraint name.
        assertThat(codeFor(violation("violates unique constraint \"ux_bookings_open_request_old\"", "23505")))
                .isEqualTo("DATA_CONFLICT");
    }

    @Test
    void theConstraintIsTakenFromTheErrorNotFromTheRowsValues() {
        assertThat(GlobalExceptionHandler.constraintName("ERROR: duplicate key value violates unique constraint "
                + "\"ux_users_email\"\n  Detail: Key (email)=(someone@example.com) already exists."))
                .isEqualTo("ux_users_email");
        assertThat(GlobalExceptionHandler.constraintName("ERROR: new row for relation \"payments\" violates check "
                + "constraint \"ck_payments_amount\"")).isEqualTo("ck_payments_amount");
        // A value that looks like a constraint, in the detail, comes after the real one.
        assertThat(GlobalExceptionHandler.constraintName("ERROR: violates foreign key constraint \"fk_a\" "
                + "Detail: Key (note)=(constraint \"ux_bookings_open_request\") is not present."))
                .isEqualTo("fk_a");
        assertThat(GlobalExceptionHandler.constraintName("ERROR: null value in column \"email\" violates not-null"))
                .isNull();
        assertThat(GlobalExceptionHandler.constraintName(null)).isNull();
    }

    @Test
    void theLogNamesTheConstraintButNotTheRow(CapturedOutput output) {
        handler.handleDataIntegrity(violation("ERROR: duplicate key value violates unique constraint "
                + "\"ux_users_email\" Detail: Key (email)=(leak-check@example.com) already exists.", "23505"), request);
        assertThat(output.getAll()).contains("ux_users_email", "23505").doesNotContain("leak-check@example.com");
    }

    private static final String HIDDEN = "Remove the control or hidden formatting characters from this text.";
    private static final String ONE_LINE = "Enter your name on one line.";

    @SuppressWarnings("unused")
    private static void register(String body) {
    }

    private static FieldError fieldError(String field, String rule, String message) {
        return new FieldError("register", field, "rejected", false,
                new String[] {rule + ".register." + field, rule + "." + field, rule}, null, message);
    }

    private java.util.Map<String, String> fieldsFor(FieldError... errors) throws Exception {
        MapBindingResult result = new MapBindingResult(new HashMap<>(), "register");
        for (FieldError error : errors) {
            result.addError(error);
        }
        MethodParameter parameter = new MethodParameter(
                GlobalExceptionHandlerTest.class.getDeclaredMethod("register", String.class), 0);
        ResponseEntity<ApiErrorResponse> response =
                handler.handleBodyValidation(new MethodArgumentNotValidException(parameter, result), request);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        return response.getBody().error().fields();
    }

    @Test
    void aSpecificRuleWinsOverThePlainTextRuleWhicheverComesFirst() throws Exception {
        FieldError plainText = fieldError("fullName", "PlainText", HIDDEN);
        FieldError oneLine = fieldError("fullName", "Pattern", ONE_LINE);
        assertThat(fieldsFor(plainText, oneLine)).containsEntry("fullName", ONE_LINE);
        assertThat(fieldsFor(oneLine, plainText)).containsEntry("fullName", ONE_LINE);
    }

    @Test
    void thePlainTextMessageStaysWhenItIsTheOnlyRuleBroken() throws Exception {
        assertThat(fieldsFor(fieldError("note", "PlainText", HIDDEN), fieldError("fullName", "Size", "Too long.")))
                .containsEntry("note", HIDDEN)
                .containsEntry("fullName", "Too long.")
                .hasSize(2);
    }

    @Test
    void betweenTwoSpecificRulesTheFirstStillWins() throws Exception {
        assertThat(fieldsFor(fieldError("fullName", "NotBlank", "Enter your name."),
                fieldError("fullName", "Size", "Too long."))).containsEntry("fullName", "Enter your name.");
    }
}
