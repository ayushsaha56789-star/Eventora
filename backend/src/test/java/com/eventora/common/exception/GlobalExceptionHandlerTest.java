package com.eventora.common.exception;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.common.api.ApiErrorResponse;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;

/** Database constraint violations reach clients as the same codes the services use. */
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
}
