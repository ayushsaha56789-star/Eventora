package com.eventora.user;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** An account. The password is stored only as a BCrypt hash. */
@Getter
@Setter
@Entity
@Table(name = "users")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class User extends BaseEntity {

    /** Always lower case (enforced by a CHECK constraint). */
    @Column(nullable = false, length = 254)
    private String email;

    @Column(name = "password_hash", nullable = false, length = 100)
    private String passwordHash;

    @Column(name = "full_name", nullable = false, length = 120)
    private String fullName;

    @Column(length = 20)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Role role;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private UserStatus status = UserStatus.ACTIVE;

    /** {@code en} or {@code hi}. */
    @Column(name = "preferred_language", nullable = false, length = 5)
    private String preferredLanguage = "en";

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    /**
     * When the password last changed, to the second (a CHECK constraint holds it to that). Access
     * tokens issued before it are refused (auth/AccountCheckFilter). Null: never changed.
     */
    @Column(name = "password_changed_at")
    private Instant passwordChangedAt;

    @Column(name = "is_demo", nullable = false)
    private boolean demo;

    /** "Email me my notifications", on the account page. Only matters when the server sends emails. */
    @Column(name = "email_notifications", nullable = false)
    private boolean emailNotifications = true;

    public User(String email, String passwordHash, String fullName, Role role) {
        this.email = email;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.role = role;
    }

    public boolean isSuspended() {
        return status == UserStatus.SUSPENDED;
    }
}
