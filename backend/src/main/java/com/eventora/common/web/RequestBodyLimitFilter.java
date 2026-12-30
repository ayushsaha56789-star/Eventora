package com.eventora.common.web;

import com.eventora.common.api.ApiErrorResponse;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.json.JsonMapper;

/**
 * Refuses request bodies bigger than anything the app sends, before anything reads them.
 *
 * <p>Without this, a JSON body is read whole (Jackson builds every string) before validation can
 * refuse it, so about 20 parallel requests of 8 MB to {@code /api/auth/register}, which needs no
 * sign-in, filled the 256 MB heap and stopped the server (B7 memory check, docs/SECURITY.md).
 *
 * <p>The limit is {@value #MAX_BODY_BYTES} bytes. The largest real body, a bulk guest import of
 * 200 guests with every field full, is under 300 KB. The photo upload ({@link #UPLOAD_PATHS}) keeps
 * the multipart limits from application.yml instead (5 MB a file, 6 MB a request). A new upload
 * endpoint must be added to that set.
 *
 * <ul>
 *   <li>A body that declares a length over the limit gets 413 {@code PAYLOAD_TOO_LARGE} at once.</li>
 *   <li>A body without a declared length (chunked, or HTTP/2) is counted as it is read. Reading
 *       fails after the limit, which the API answers with 413 {@code PAYLOAD_TOO_LARGE} too (and
 *       closes the connection).</li>
 *   <li>Form and multipart bodies outside the upload paths must declare their length: the server
 *       parses those itself, without going through the count. Without one they get 411
 *       {@code LENGTH_REQUIRED}.</li>
 * </ul>
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class RequestBodyLimitFilter extends OncePerRequestFilter {

    public static final int MAX_BODY_BYTES = 512 * 1024;
    public static final String TOO_LARGE_MESSAGE =
            "This request is too large. Requests can be up to " + (MAX_BODY_BYTES / 1024) + " KB.";
    static final Set<String> UPLOAD_PATHS = Set.of("/api/vendors/me/media");

    private final JsonMapper jsonMapper;

    public RequestBodyLimitFilter(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if ("POST".equals(request.getMethod()) && UPLOAD_PATHS.contains(request.getRequestURI())) {
            chain.doFilter(request, response);
            return;
        }
        long length = request.getContentLengthLong();
        if (length > MAX_BODY_BYTES) {
            refuse(request, response, HttpStatus.PAYLOAD_TOO_LARGE, "PAYLOAD_TOO_LARGE", TOO_LARGE_MESSAGE);
            return;
        }
        if (length < 0) {
            if (parsedByTheServer(request.getContentType())) {
                refuse(request, response, HttpStatus.LENGTH_REQUIRED, "LENGTH_REQUIRED",
                        "Send this request with a Content-Length.");
                return;
            }
            chain.doFilter(new LimitedRequest(request), response);
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean parsedByTheServer(String contentType) {
        if (contentType == null) {
            return false;
        }
        String type = contentType.toLowerCase(Locale.ROOT).strip();
        return type.startsWith("multipart/") || type.startsWith(MediaType.APPLICATION_FORM_URLENCODED_VALUE);
    }

    private void refuse(HttpServletRequest request, HttpServletResponse response, HttpStatus status, String code,
                        String message) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        // The unread body is not wanted: closing lets the server drop the connection instead of reading it.
        response.setHeader("Connection", "close");
        jsonMapper.writeValue(response.getOutputStream(), ApiErrorResponse.of(code, message, Map.of(), request.getRequestURI()));
    }

    /**
     * Thrown while reading a body without a declared length once it passes the limit. The API then
     * answers 413 (common/exception/GlobalExceptionHandler).
     */
    public static final class BodyTooLargeException extends IOException {
        BodyTooLargeException() {
            super("The request body is larger than " + MAX_BODY_BYTES + " bytes.");
        }
    }

    private static final class LimitedRequest extends HttpServletRequestWrapper {

        private ServletInputStream stream;
        private BufferedReader reader;

        LimitedRequest(HttpServletRequest request) {
            super(request);
        }

        @Override
        public ServletInputStream getInputStream() throws IOException {
            if (reader != null) {
                throw new IllegalStateException("getReader() was already called for this request");
            }
            if (stream == null) {
                stream = new LimitedInputStream(super.getInputStream());
            }
            return stream;
        }

        @Override
        public BufferedReader getReader() throws IOException {
            if (stream != null) {
                throw new IllegalStateException("getInputStream() was already called for this request");
            }
            if (reader == null) {
                String encoding = getCharacterEncoding();
                Charset charset = encoding == null ? StandardCharsets.UTF_8 : Charset.forName(encoding);
                reader = new BufferedReader(new InputStreamReader(new LimitedInputStream(super.getInputStream()), charset));
            }
            return reader;
        }
    }

    private static final class LimitedInputStream extends ServletInputStream {

        private final ServletInputStream in;
        private long count;

        LimitedInputStream(ServletInputStream in) {
            this.in = in;
        }

        @Override
        public int read() throws IOException {
            int b = in.read();
            if (b >= 0) {
                counted(1);
            }
            return b;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            int n = in.read(buffer, offset, length);
            if (n > 0) {
                counted(n);
            }
            return n;
        }

        private void counted(int n) throws BodyTooLargeException {
            count += n;
            if (count > MAX_BODY_BYTES) {
                throw new BodyTooLargeException();
            }
        }

        @Override
        public boolean isFinished() {
            return in.isFinished();
        }

        @Override
        public boolean isReady() {
            return in.isReady();
        }

        @Override
        public void setReadListener(ReadListener listener) {
            in.setReadListener(listener);
        }
    }
}
