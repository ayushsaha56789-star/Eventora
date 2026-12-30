package com.eventora.user;

import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface UserRepository extends JpaRepository<User, Long> {

    /** {@code email} must already be normalised to lower case. */
    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    long countByRole(Role role);

    long countByDemoTrue();

    /** What auth/AccountCheckFilter checks on every signed-in request: three columns by primary key. */
    @Query("select u.status as status, u.role as role, u.passwordChangedAt as passwordChangedAt from User u where u.id = :id")
    Optional<AccountState> findAccountState(Long id);

    interface AccountState {

        UserStatus getStatus();

        Role getRole();

        Instant getPasswordChangedAt();
    }
}
