package com.eventora.team;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.event.EventMemberRepository;
import com.eventora.event.EventStatus;
import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;

/** Inviting people to plan an event, the private invitation link, roles and leaving. */
class TeamIntegrationTest extends TeamTestSupport {

    @Autowired
    private EventMemberRepository members;

    @Test
    void theOwnerInvitesSomeoneWhoSeesTheInvitationAndJoins() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        long event = eventOf(owner);

        var made = inviteCall(owner.auth(), event, asha.email().toUpperCase(), "EDITOR")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("INVITED"))
                .andExpect(jsonPath("$.data.role").value("EDITOR"))
                .andExpect(jsonPath("$.data.email").value(asha.email()))
                .andExpect(jsonPath("$.data.name").value(nullValue()))
                .andExpect(jsonPath("$.data.you").value(false))
                .andExpect(jsonPath("$.data.inviteToken", matchesPattern("[A-Za-z0-9_-]{43}")))
                .andExpect(jsonPath("$.data.inviteExpiresAt").isNotEmpty());
        String token = JsonPath.read(body(made), "$.data.inviteToken");

        // The link code is shown once: the team list never has it.
        getAs("/api/events/" + event + "/members", owner.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventId").value(event))
                .andExpect(jsonPath("$.data.myRole").value("OWNER"))
                .andExpect(jsonPath("$.data.canManage").value(true))
                .andExpect(jsonPath("$.data.memberLimit").value(TeamService.MAX_MEMBERS))
                .andExpect(jsonPath("$.data.members", hasSize(2)))
                .andExpect(jsonPath("$.data.members[0].role").value("OWNER"))
                .andExpect(jsonPath("$.data.members[0].you").value(true))
                .andExpect(jsonPath("$.data.members[0].name").value("Neha Kapoor"))
                .andExpect(jsonPath("$.data.members[0].email").value(owner.email()))
                .andExpect(jsonPath("$.data.members[1].status").value("INVITED"))
                .andExpect(jsonPath("$.data.members[1].email").value(asha.email()))
                .andExpect(jsonPath("$.data.members[*].inviteToken", everyItem(nullValue())))
                .andExpect(content().string(not(containsString(token))));

        // Anyone with the link sees what it is for, without an account, and only part of the address.
        preview(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.event.title").value("Test party"))
                .andExpect(jsonPath("$.data.event.eventType.code").value("birthday"))
                .andExpect(jsonPath("$.data.event.city").value("Pune"))
                .andExpect(jsonPath("$.data.event.demo").value(false))
                .andExpect(jsonPath("$.data.invitedBy").value("Neha Kapoor"))
                .andExpect(jsonPath("$.data.role").value("EDITOR"))
                .andExpect(jsonPath("$.data.inviteEmail").value("te***@example.test"))
                .andExpect(jsonPath("$.data.status").value("INVITED"))
                .andExpect(jsonPath("$.data.open").value(true))
                .andExpect(jsonPath("$.data.closedReason").value(nullValue()))
                .andExpect(jsonPath("$.data.expiresAt").isNotEmpty())
                .andExpect(jsonPath("$.data.event.id").doesNotExist())
                .andExpect(content().string(not(containsString(asha.email()))));

        accept(token, asha.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventId").value(event))
                .andExpect(jsonPath("$.data.role").value("EDITOR"));

        getAs("/api/events/" + event, asha.auth()).andExpect(status().isOk());
        getAs("/api/events/" + event + "/members", asha.auth())
                .andExpect(jsonPath("$.data.myRole").value("EDITOR"))
                .andExpect(jsonPath("$.data.canManage").value(false))
                .andExpect(jsonPath("$.data.members[1].status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.members[1].name").value("Asha Rao"))
                .andExpect(jsonPath("$.data.members[1].you").value(true))
                .andExpect(jsonPath("$.data.members[1].email").value(asha.email()))
                .andExpect(jsonPath("$.data.members[1].respondedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.members[1].inviteExpiresAt").value(nullValue()))
                // Only the owner sees everyone's address.
                .andExpect(jsonPath("$.data.members[0].email").value(nullValue()));

        getAs("/api/notifications", owner.auth())
                .andExpect(jsonPath("$.data.items[0].type").value("MEMBER_JOINED"))
                .andExpect(jsonPath("$.data.items[0].title").value("Asha Rao joined Test party"))
                .andExpect(jsonPath("$.data.items[0].link").value("/app/events/" + event + "/team"));

        // The link has done its job.
        preview(token)
                .andExpect(jsonPath("$.data.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.open").value(false))
                .andExpect(jsonPath("$.data.closedReason").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.expiresAt").value(nullValue()));
        accept(token, asha.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVITE_CLOSED"));
    }

    @Test
    void onlyTheInvitedCustomerAccountCanAccept() throws Exception {
        Person owner = person("Owner");
        Person invited = person("Invited");
        Person someoneElse = person("Someone Else");
        long event = eventOf(owner);
        Invite invite = invite(owner, event, invited.email(), "VIEWER");

        accept(invite.token(), someoneElse.auth())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("INVITE_EMAIL_MISMATCH"));
        accept(invite.token(), null).andExpect(status().isUnauthorized());
        accept(invite.token(), vendor(MARIGOLD_LOGIN)).andExpect(status().isForbidden());

        // A code that isn't one, or one nobody was given, finds nothing.
        preview("not-a-code").andExpect(status().isNotFound());
        preview("A".repeat(43)).andExpect(status().isNotFound());
        decline("A".repeat(43)).andExpect(status().isNotFound());
        accept("A".repeat(43), invited.auth()).andExpect(status().isNotFound());

        // Nobody else gets into the event; it isn't even there for them.
        getAs("/api/events/" + event + "/members", someoneElse.auth()).andExpect(status().isNotFound());
        getAs("/api/events/" + event, someoneElse.auth()).andExpect(status().isNotFound());

        preview(invite.token()).andExpect(jsonPath("$.data.open").value(true));
        accept(invite.token(), invited.auth()).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("VIEWER"));
    }

    @Test
    void aDeclinedInvitationCanBeMadeAgain() throws Exception {
        Person owner = person("Owner");
        Person ravi = person("Ravi");
        long event = eventOf(owner);
        Invite first = invite(owner, event, ravi.email(), "EDITOR");

        decline(first.token())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("DECLINED"))
                .andExpect(jsonPath("$.data.closedReason").value("DECLINED"))
                .andExpect(jsonPath("$.data.open").value(false));
        getAs("/api/notifications", owner.auth())
                .andExpect(jsonPath("$.data.items[0].type").value("INVITE_DECLINED"))
                .andExpect(jsonPath("$.data.items[0].body", containsString(ravi.email())));
        accept(first.token(), ravi.auth()).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVITE_CLOSED"));
        decline(first.token()).andExpect(status().isConflict());

        getAs("/api/events/" + event + "/members", owner.auth())
                .andExpect(jsonPath("$.data.members[1].status").value("DECLINED"))
                .andExpect(jsonPath("$.data.members[1].respondedAt").isNotEmpty());

        // Inviting the address again opens the same row with a new link; the old one finds nothing.
        Invite again = invite(owner, event, ravi.email(), "VIEWER");
        assertThat(again.memberId()).isEqualTo(first.memberId());
        assertThat(again.token()).isNotEqualTo(first.token());
        preview(first.token()).andExpect(status().isNotFound());
        accept(again.token(), ravi.auth()).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("VIEWER"));
    }

    @Test
    void aNewLinkEndsTheOldOne() throws Exception {
        Person owner = person("Owner");
        Person meera = person("Meera");
        long event = eventOf(owner);
        Invite invite = invite(owner, event, meera.email(), "EDITOR");

        var renewed = postEmpty("/api/events/" + event + "/members/" + invite.memberId() + "/link", owner.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("INVITED"))
                .andExpect(jsonPath("$.data.inviteToken", matchesPattern("[A-Za-z0-9_-]{43}")));
        String token = JsonPath.read(body(renewed), "$.data.inviteToken");
        assertThat(token).isNotEqualTo(invite.token());

        preview(invite.token()).andExpect(status().isNotFound());
        accept(invite.token(), meera.auth()).andExpect(status().isNotFound());
        accept(token, meera.auth()).andExpect(status().isOk());

        // Someone who joined, and the owner, have no link to renew.
        postEmpty("/api/events/" + event + "/members/" + invite.memberId() + "/link", owner.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVITE_CLOSED"));
        long ownerId = longAt(getAs("/api/events/" + event + "/members", owner.auth()), "$.data.myMemberId");
        postEmpty("/api/events/" + event + "/members/" + ownerId + "/link", owner.auth())
                .andExpect(status().isConflict());
    }

    @Test
    void anExpiredInvitationSaysSoAndCanBeRenewed() throws Exception {
        Person owner = person("Owner");
        Person kabir = person("Kabir");
        long event = eventOf(owner);
        Invite invite = invite(owner, event, kabir.email(), "VIEWER");

        var row = members.findById(invite.memberId()).orElseThrow();
        row.setInviteExpiresAt(Instant.now().minusSeconds(60));
        members.save(row);

        preview(invite.token())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("INVITED"))
                .andExpect(jsonPath("$.data.open").value(false))
                .andExpect(jsonPath("$.data.closedReason").value("EXPIRED"));
        accept(invite.token(), kabir.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("INVITE_CLOSED"))
                .andExpect(jsonPath("$.error.message", containsString("expired")));
        decline(invite.token()).andExpect(status().isConflict());

        var renewed = postEmpty("/api/events/" + event + "/members/" + invite.memberId() + "/link", owner.auth())
                .andExpect(status().isOk());
        accept(JsonPath.read(body(renewed), "$.data.inviteToken"), kabir.auth()).andExpect(status().isOk());
    }

    @Test
    void nothingChangesOnceTheEventIsClosedButMembersCanStillLeave() throws Exception {
        Person owner = person("Owner");
        Person member = person("Member");
        Person late = person("Late");
        long event = eventOf(owner);
        long memberId = join(owner, event, member, "EDITOR");
        Invite open = invite(owner, event, late.email(), "VIEWER");

        close(event, EventStatus.CANCELLED);

        preview(open.token())
                .andExpect(jsonPath("$.data.open").value(false))
                .andExpect(jsonPath("$.data.closedReason").value("EVENT_CLOSED"));
        accept(open.token(), late.auth()).andExpect(status().isConflict());
        inviteCall(owner.auth(), event, uniqueEmail("x"), "VIEWER")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
        deleteAs("/api/events/" + event + "/members/" + open.memberId(), owner.auth())
                .andExpect(status().isConflict());
        getAs("/api/events/" + event + "/members", owner.auth())
                .andExpect(jsonPath("$.data.canManage").value(false));

        deleteAs("/api/events/" + event + "/members/" + memberId, member.auth()).andExpect(status().isOk());
        getAs("/api/events/" + event, member.auth()).andExpect(status().isNotFound());
    }

    @Test
    void eachRoleOnEachEndpoint() throws Exception {
        Person owner = person("Owner");
        Person editor = person("Editor");
        Person viewer = person("Viewer");
        long event = eventOf(owner);
        long editorId = join(owner, event, editor, "EDITOR");
        long viewerId = join(owner, event, viewer, "VIEWER");
        long ownerId = longAt(getAs("/api/events/" + event + "/members", owner.auth()), "$.data.myMemberId");
        String team = "/api/events/" + event + "/members";
        String expense = "{\"title\":\"Return gifts\",\"amount\":2500,\"paidAmount\":0}";

        // Everyone reads the team; only the owner manages it.
        for (Person p : List.of(editor, viewer)) {
            getAs(team, p.auth()).andExpect(status().isOk()).andExpect(jsonPath("$.data.members", hasSize(3)));
            inviteCall(p.auth(), event, uniqueEmail("x"), "VIEWER")
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.error.code").value("EVENT_OWNER_ONLY"));
            patchJson(team + "/" + ownerId, p.auth(), "{\"role\":\"VIEWER\"}").andExpect(status().isForbidden());
            postEmpty(team + "/" + ownerId + "/link", p.auth()).andExpect(status().isForbidden());
            deleteAs(team + "/" + ownerId, p.auth()).andExpect(status().isForbidden());
        }
        deleteAs(team + "/" + viewerId, editor.auth()).andExpect(status().isForbidden());

        // Editors change the plans; viewers read them.
        postJson("/api/events/" + event + "/expenses", editor.auth(), expense).andExpect(status().isCreated());
        postJson("/api/events/" + event + "/expenses", viewer.auth(), expense)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("EVENT_READ_ONLY"));
        getAs("/api/events/" + event + "/budget", viewer.auth()).andExpect(status().isOk());

        // The owner changes roles, but never their own.
        patchJson(team + "/" + viewerId, owner.auth(), "{\"role\":\"EDITOR\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("EDITOR"))
                .andExpect(jsonPath("$.data.name").value("Viewer"));
        postJson("/api/events/" + event + "/expenses", viewer.auth(), expense).andExpect(status().isCreated());
        patchJson(team + "/" + editorId, owner.auth(), "{\"role\":\"OWNER\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.role").isNotEmpty());
        patchJson(team + "/" + ownerId, owner.auth(), "{\"role\":\"EDITOR\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("OWNER_ROLE_FIXED"));
        deleteAs(team + "/" + ownerId, owner.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("OWNER_CANNOT_LEAVE"));

        // A member id from another event is not found here.
        long otherEvent = eventOf(owner);
        long otherOwnerId = longAt(getAs("/api/events/" + otherEvent + "/members", owner.auth()), "$.data.myMemberId");
        patchJson(team + "/" + otherOwnerId, owner.auth(), "{\"role\":\"EDITOR\"}").andExpect(status().isNotFound());

        // A member leaves; the owner removes another.
        deleteAs(team + "/" + editorId, editor.auth()).andExpect(status().isOk());
        getAs("/api/events/" + event, editor.auth()).andExpect(status().isNotFound());
        deleteAs(team + "/" + viewerId, owner.auth()).andExpect(status().isOk());
        getAs(team, viewer.auth()).andExpect(status().isNotFound());
        getAs(team, owner.auth()).andExpect(jsonPath("$.data.members", hasSize(1)));
    }

    @Test
    void invitationRules() throws Exception {
        Person owner = person("Owner");
        Person joined = person("Joined");
        long event = eventOf(owner);
        join(owner, event, joined, "EDITOR");
        String pending = uniqueEmail("pending");
        invite(owner, event, pending, "VIEWER");

        inviteCall(owner.auth(), event, owner.email().toUpperCase(), "EDITOR")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("CANNOT_INVITE_SELF"));
        inviteCall(owner.auth(), event, pending, "EDITOR")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MEMBER_EXISTS"));
        inviteCall(owner.auth(), event, joined.email(), "VIEWER")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MEMBER_EXISTS"));
        inviteCall(owner.auth(), event, uniqueEmail("x"), "OWNER")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.role").isNotEmpty());
        inviteCall(owner.auth(), event, "not-an-email", "EDITOR")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email").isNotEmpty());
    }

    @Test
    void anEventHasRoomForTwentyPeopleAndTwoInvitationsAtOnceCantPassIt() throws Exception {
        Person owner = person("Owner");
        long event = eventOf(owner);
        // The owner, one who joined and 17 invitations: 19 places taken.
        join(owner, event, person("Joined"), "EDITOR");
        Invite declined = null;
        for (int i = 0; i < 17; i++) {
            Invite made = invite(owner, event, uniqueEmail("guest" + i), "VIEWER");
            if (i == 0) {
                declined = made;
            }
        }

        // Two invitations for the last place, sent at the same moment: one gets it.
        List<Integer> statuses = concurrently(2, i -> inviteCall(owner.auth(), event, uniqueEmail("race" + i), "VIEWER")
                .andReturn().getResponse().getStatus());
        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        inviteCall(owner.auth(), event, uniqueEmail("full"), "VIEWER")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MEMBERS_LIMIT"));

        // A declined invitation gives its place back.
        decline(declined.token()).andExpect(status().isOk());
        inviteCall(owner.auth(), event, uniqueEmail("now"), "VIEWER").andExpect(status().isCreated());
        // And reopening a declined one needs a free place.
        postEmpty("/api/events/" + event + "/members/" + declined.memberId() + "/link", owner.auth())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("MEMBERS_LIMIT"));
    }

    @Test
    void theLinkIsLimitedPerClientAddress() throws Exception {
        // eventora.rsvp.max-views is 40 in the test profile; a malformed code still counts.
        for (int i = 0; i < 40; i++) {
            preview("x").andExpect(status().isNotFound());
        }
        preview("x")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, matchesPattern("[1-9][0-9]{0,2}")))
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));

        // Answers are counted apart (max-replies 10), and other addresses are not affected.
        for (int i = 0; i < 10; i++) {
            decline("x").andExpect(status().isNotFound());
        }
        decline("x").andExpect(status().isTooManyRequests());
        mvc.perform(get("/api/events/invites/x").with(r -> {
            r.setRemoteAddr("192.0.2.250");
            return r;
        })).andExpect(status().isNotFound());
    }
}
