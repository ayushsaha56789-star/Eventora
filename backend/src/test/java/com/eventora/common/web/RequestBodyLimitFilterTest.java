package com.eventora.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import jakarta.servlet.FilterChain;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.json.JsonMapper;

/** The body limit before anything reads the body (B7 memory check). */
class RequestBodyLimitFilterTest {

    private static final int MAX = RequestBodyLimitFilter.MAX_BODY_BYTES;

    private final RequestBodyLimitFilter filter = new RequestBodyLimitFilter(JsonMapper.builder().build());
    private final AtomicInteger bytesRead = new AtomicInteger(-1);
    private final FilterChain readEverything = (req, res) -> bytesRead.set(req.getInputStream().readAllBytes().length);

    /** A body sent without Content-Length, as with chunked transfer or HTTP/2. */
    private static final class Chunked extends MockHttpServletRequest {
        Chunked(String method, String uri, byte[] body, String contentType) {
            super(method, uri);
            setContent(body);
            setContentType(contentType);
        }

        @Override
        public int getContentLength() {
            return -1;
        }

        @Override
        public long getContentLengthLong() {
            return -1;
        }
    }

    private static MockHttpServletRequest declared(String method, String uri, int size, String contentType) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, uri);
        request.setContent(new byte[size]);
        request.setContentType(contentType);
        return request;
    }

    @Test
    void refusesADeclaredLengthOverTheLimitWithoutReadingIt() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(declared("POST", "/api/auth/register", MAX + 1, "application/json"), response, readEverything);

        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(response.getHeader("Connection")).isEqualTo("close");
        assertThat(response.getContentAsString(StandardCharsets.UTF_8))
                .contains("\"success\":false", "\"code\":\"PAYLOAD_TOO_LARGE\"", "/api/auth/register");
        assertThat(bytesRead.get()).isEqualTo(-1);
    }

    @Test
    void letsABodyOfExactlyTheLimitThrough() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(declared("PUT", "/api/events/1/guests/bulk", MAX, "application/json"), response, readEverything);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(bytesRead.get()).isEqualTo(MAX);
    }

    @Test
    void countsABodyWithoutADeclaredLengthAsItIsRead() throws Exception {
        filter.doFilter(new Chunked("POST", "/api/events", new byte[MAX], "application/json"),
                new MockHttpServletResponse(), readEverything);
        assertThat(bytesRead.get()).isEqualTo(MAX);

        assertThatThrownBy(() -> filter.doFilter(new Chunked("POST", "/api/events", new byte[MAX + 1], "application/json"),
                new MockHttpServletResponse(), readEverything))
                .isInstanceOf(RequestBodyLimitFilter.BodyTooLargeException.class);
    }

    @Test
    void countsThroughTheReaderToo() {
        FilterChain readText = (req, res) -> req.getReader().transferTo(java.io.Writer.nullWriter());

        assertThatThrownBy(() -> filter.doFilter(new Chunked("POST", "/api/events", new byte[MAX + 1], "text/plain"),
                new MockHttpServletResponse(), readText))
                .isInstanceOf(RequestBodyLimitFilter.BodyTooLargeException.class);
    }

    @Test
    void wantsALengthForFormsAndMultipartTheServerWouldParseItself() throws Exception {
        for (String type : new String[] {"multipart/form-data; boundary=x", "application/x-www-form-urlencoded"}) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(new Chunked("POST", "/api/events", new byte[10], type), response, readEverything);

            assertThat(response.getStatus()).isEqualTo(411);
            assertThat(response.getContentAsString(StandardCharsets.UTF_8)).contains("\"code\":\"LENGTH_REQUIRED\"");
        }
        assertThat(bytesRead.get()).isEqualTo(-1);
    }

    @Test
    void thePhotoUploadKeepsTheMultipartLimitsInstead() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(declared("POST", "/api/vendors/me/media", 5 * 1024 * 1024, "multipart/form-data; boundary=x"),
                response, readEverything);
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(bytesRead.get()).isEqualTo(5 * 1024 * 1024);

        MockHttpServletResponse other = new MockHttpServletResponse();
        filter.doFilter(declared("PUT", "/api/vendors/me/media", MAX + 1, "application/json"), other, readEverything);
        assertThat(other.getStatus()).isEqualTo(413);
    }
}
