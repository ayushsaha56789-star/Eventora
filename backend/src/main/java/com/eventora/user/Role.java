package com.eventora.user;

/** Account role. It is stored in {@code users.role} and carried in the JWT {@code role} claim. */
public enum Role {
    CUSTOMER,
    VENDOR,
    ADMIN
}
