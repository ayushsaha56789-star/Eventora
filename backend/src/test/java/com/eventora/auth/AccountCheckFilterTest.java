package com.eventora.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

/** The time rules the filter uses to refuse access tokens issued before a password change. */
class AccountCheckFilterTest {

    private static final Instant SECOND = Instant.parse("2026-12-30T10:15:30Z");

    @Test
    void aChangeIsStoredRoundedDownToTheSecondLikeATokensIssueTime() {
        assertThat(AccountCheckFilter.passwordChangeTime(SECOND.plusMillis(700))).isEqualTo(SECOND);
        assertThat(AccountCheckFilter.passwordChangeTime(SECOND.plusNanos(999_999_999))).isEqualTo(SECOND);
        assertThat(AccountCheckFilter.passwordChangeTime(SECOND)).isEqualTo(SECOND);
    }

    @Test
    void theTokenAChangeHandsBackIsNotBeforeIt() {
        // A change at .700: the new token's iat is the same whole second, so it is let through.
        Instant changedAt = AccountCheckFilter.passwordChangeTime(SECOND.plusMillis(700));
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(SECOND, changedAt)).isFalse();
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(SECOND.plusSeconds(60), changedAt)).isFalse();
    }

    @Test
    void tokensFromEarlierSecondsAreRefused() {
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(SECOND.minusSeconds(1), SECOND)).isTrue();
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(SECOND.minusSeconds(600), SECOND)).isTrue();
    }

    @Test
    void anAccountThatNeverChangedItsPasswordAcceptsAnyTokenAndATokenWithoutIatIsRefusedOnceItHas() {
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(SECOND, null)).isFalse();
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(null, null)).isFalse();
        assertThat(AccountCheckFilter.issuedBeforePasswordChange(null, SECOND)).isTrue();
    }
}
