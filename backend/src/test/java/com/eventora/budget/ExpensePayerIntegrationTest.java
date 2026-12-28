package com.eventora.budget;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.event.EventStatus;
import com.eventora.team.TeamTestSupport;
import com.jayway.jsonpath.JsonPath;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

/** Recording which member of the event paid an expense. */
class ExpensePayerIntegrationTest extends TeamTestSupport {

    private static String expenses(long event) {
        return "/api/events/" + event + "/expenses";
    }

    private long expense(String auth, long event, String title) throws Exception {
        return longAt(postJson(expenses(event), auth,
                "{\"title\":\"%s\",\"amount\":2500,\"paidAmount\":1000}".formatted(title))
                .andExpect(status().isCreated()), "$.data.id");
    }

    private ResultActions payer(String auth, long event, long expense, Long memberId) throws Exception {
        return putJson(expenses(event) + "/" + expense + "/paid-by", auth, "{\"memberId\":" + memberId + "}");
    }

    private long myMemberId(Person who, long event) throws Exception {
        return longAt(getAs("/api/events/" + event + "/members", who.auth()).andExpect(status().isOk()),
                "$.data.myMemberId");
    }

    @Test
    void anEditorRecordsWhoPaidAndEveryoneSeesIt() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        Person ravi = person("Ravi Iyer");
        long event = eventOf(owner);
        long ownerId = myMemberId(owner, event);
        long ashaId = join(owner, event, asha, "EDITOR");
        join(owner, event, ravi, "VIEWER");

        // A new expense says nobody is recorded yet: the key is there, with null.
        var created = postJson(expenses(event), owner.auth(), "{\"title\":\"Cake\",\"amount\":2500}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.paidBy").value(nullValue()));
        Map<String, Object> dto = JsonPath.read(body(created), "$.data");
        assertThat(dto).containsKey("paidBy");
        long cake = longAt(created, "$.data.id");

        payer(owner.auth(), event, cake, ashaId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Saved who paid."))
                .andExpect(jsonPath("$.data.id").value(cake))
                .andExpect(jsonPath("$.data.paidBy.memberId").value(ashaId))
                .andExpect(jsonPath("$.data.paidBy.name").value("Asha Rao"));

        // The expenses list and the budget both show it, to every member.
        getAs(expenses(event), ravi.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].paidBy.name").value("Asha Rao"));
        getAs("/api/events/" + event + "/budget", ravi.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.expenses[0].paidBy.memberId").value(ashaId));

        // An editor changes it; changing the expense itself keeps it.
        payer(asha.auth(), event, cake, ownerId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paidBy.name").value("Neha Kapoor"));
        putJson(expenses(event) + "/" + cake, owner.auth(), "{\"title\":\"Birthday cake\",\"amount\":2800}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Birthday cake"))
                .andExpect(jsonPath("$.data.paidBy.memberId").value(ownerId));

        // null clears it.
        payer(owner.auth(), event, cake, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paidBy").value(nullValue()));
        putJson(expenses(event) + "/" + cake + "/paid-by", owner.auth(), "{}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paidBy").value(nullValue()));
    }

    @Test
    void onlySomeoneWhoJoinedThisEventCanBeThePayer() throws Exception {
        Person owner = person("Neha Kapoor");
        Person ravi = person("Ravi Iyer");
        Person dev = person("Dev Malhotra");
        long event = eventOf(owner);
        join(owner, event, ravi, "VIEWER");
        long pending = invite(owner, event, uniqueEmail("pending"), "EDITOR").memberId();
        Invite declinedInvite = invite(owner, event, uniqueEmail("declined"), "EDITOR");
        decline(declinedInvite.token()).andExpect(status().isOk());
        long declined = declinedInvite.memberId();
        long otherEvent = eventOf(owner);
        long devElsewhere = join(owner, otherEvent, dev, "EDITOR");
        long cake = expense(owner.auth(), event, "Cake");

        // A viewer can't record it.
        payer(ravi.auth(), event, cake, myMemberId(ravi, event)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("EVENT_READ_ONLY"));

        for (long notJoined : new long[] {pending, declined, devElsewhere, 999_999_999L}) {
            payer(owner.auth(), event, cake, notJoined).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("PAYER_NOT_MEMBER"));
        }
        payer(owner.auth(), event, cake, -5L).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.memberId").isNotEmpty());

        // The expense must be this event's; outsiders see nothing.
        payer(owner.auth(), otherEvent, cake, devElsewhere).andExpect(status().isNotFound());
        payer(owner.auth(), event, 999_999_999L, null).andExpect(status().isNotFound());
        payer(dev.auth(), event, cake, null).andExpect(status().isNotFound());

        getAs(expenses(event), owner.auth()).andExpect(jsonPath("$.data[0].paidBy").value(nullValue()));
    }

    @Test
    void thePayerStaysOnRecordAfterTheyLeave() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        long event = eventOf(owner);
        long ashaId = join(owner, event, asha, "EDITOR");
        long cake = expense(owner.auth(), event, "Cake");
        payer(owner.auth(), event, cake, ashaId).andExpect(status().isOk());

        deleteAs("/api/events/" + event + "/members/" + ashaId, asha.auth()).andExpect(status().isOk());

        getAs(expenses(event), owner.auth())
                .andExpect(jsonPath("$.data[0].paidBy.memberId").value(ashaId))
                .andExpect(jsonPath("$.data[0].paidBy.name").value("Asha Rao"));
        // ...but she can't be recorded again until she rejoins.
        long other = expense(owner.auth(), event, "Balloons");
        payer(owner.auth(), event, other, ashaId).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("PAYER_NOT_MEMBER"));
    }

    @Test
    void aClosedEventKeepsItsRecord() throws Exception {
        Person owner = person("Neha Kapoor");
        long event = eventOf(owner);
        long cake = expense(owner.auth(), event, "Cake");
        close(event, EventStatus.CANCELLED);
        payer(owner.auth(), event, cake, myMemberId(owner, event)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
    }
}
