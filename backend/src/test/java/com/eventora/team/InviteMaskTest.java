package com.eventora.team;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** The invitation link shows the address it was sent to only in part. */
class InviteMaskTest {

    @Test
    void showsTheStartAndTheDomain() {
        assertThat(InviteService.mask("asha.rao@example.com")).isEqualTo("as***@example.com");
        assertThat(InviteService.mask("abc@x.in")).isEqualTo("ab***@x.in");
    }

    @Test
    void shortNamesShowOneLetter() {
        assertThat(InviteService.mask("ab@x.in")).isEqualTo("a***@x.in");
        assertThat(InviteService.mask("a@x.in")).isEqualTo("a***@x.in");
    }

    @Test
    void somethingThatIsNotAnAddressShowsNothing() {
        assertThat(InviteService.mask("@x.in")).isEqualTo("***");
        assertThat(InviteService.mask("no-at-sign")).isEqualTo("***");
    }
}
