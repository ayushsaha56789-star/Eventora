package com.eventora.auth;

import com.eventora.user.Role;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * The signed-in user, read from a validated JWT. Add a parameter of this type to a controller
 * method to receive it (see {@link AuthUserArgumentResolver}).
 */
public record AuthUser(Long id, String email, String name, Role role) {

    static AuthUser fromJwt(Jwt jwt) {
        return new AuthUser(Long.valueOf(jwt.getSubject()), jwt.getClaimAsString("email"),
                jwt.getClaimAsString("name"), Role.valueOf(jwt.getClaimAsString("role")));
    }

    public boolean is(Role expected) {
        return role == expected;
    }
}
