package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.eventora.common.exception.ApiException;
import com.eventora.config.AddressLimitProperties;
import com.eventora.user.UserService;
import java.time.Clock;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** Sign-ups and sign-ins counted per client address, whatever the email (B7). */
class AuthControllerAddressLimitTest {

    private final AuthService authService = mock(AuthService.class);
    private final AuthController controller = new AuthController(authService, mock(UserService.class),
            mock(RefreshCookies.class), new AddressLimitProperties(2, 3, Duration.ofMinutes(15)), Clock.systemUTC());

    private static MockHttpServletRequest from(String address) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/register");
        request.setRemoteAddr(address);
        return request;
    }

    @Test
    void signUpsAreLimitedPerAddress() {
        when(authService.register(any())).thenReturn(new AuthService.SignedIn(null, null));

        controller.register(null, from("203.0.113.10"), new MockHttpServletResponse());
        controller.register(null, from("203.0.113.10"), new MockHttpServletResponse());
        MockHttpServletResponse refused = new MockHttpServletResponse();

        assertThatThrownBy(() -> controller.register(null, from("203.0.113.10"), refused))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                    assertThat(e.getCode()).isEqualTo("TOO_MANY_REQUESTS");
                });
        assertThat(refused.getHeader("Retry-After")).isNotBlank();
        verify(authService, times(2)).register(any());

        controller.register(null, from("203.0.113.11"), new MockHttpServletResponse());
        verify(authService, times(3)).register(any());
    }

    @Test
    void signInsAreLimitedPerAddressWhateverTheEmail() {
        when(authService.login(any(), anyString())).thenReturn(new AuthService.SignedIn(null, null));
        for (int i = 0; i < 3; i++) {
            controller.login(null, from("198.51.100.7"), new MockHttpServletResponse());
        }

        assertThatThrownBy(() -> controller.login(null, from("198.51.100.7"), new MockHttpServletResponse()))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        verify(authService, times(3)).login(any(), anyString());
    }

    @Test
    void addressesInOneIpv6HomeShareACount() {
        when(authService.login(any(), anyString())).thenReturn(new AuthService.SignedIn(null, null));
        controller.login(null, from("2001:db8:5:6::1"), new MockHttpServletResponse());
        controller.login(null, from("2001:db8:5:6::2"), new MockHttpServletResponse());
        controller.login(null, from("2001:db8:5:6:ffff::3"), new MockHttpServletResponse());

        assertThatThrownBy(() -> controller.login(null, from("2001:db8:5:6::99"), new MockHttpServletResponse()))
                .isInstanceOf(ApiException.class);
        // The failed-attempt limiter gets the same /64 key, so changing address inside it doesn't reset it.
        verify(authService, times(3)).login(any(), eq("20010db800050006::/64"));
    }
}
