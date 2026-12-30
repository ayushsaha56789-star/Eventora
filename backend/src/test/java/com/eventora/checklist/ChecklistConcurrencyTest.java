package com.eventora.checklist;

import static org.assertj.core.api.Assertions.assertThat;

import com.eventora.team.TeamTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** Two people changing one checklist at the same moment: the limit and the suggested plan still hold. */
class ChecklistConcurrencyTest extends TeamTestSupport {

    @Autowired
    private JdbcTemplate jdbc;

    private int tasksOf(long event) {
        return jdbc.queryForObject("select count(*) from tasks where event_id = ?", Integer.class, event);
    }

    @Test
    void theLastPlaceOnAFullChecklistGoesToOneTask() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);
        jdbc.update("insert into tasks (event_id, title) select ?, 'Task ' || n from generate_series(1, ?) n",
                event, ChecklistService.MAX_TASKS - 1);

        List<Integer> statuses = concurrently(2, i -> postJson("/api/events/" + event + "/tasks", owner,
                "{\"title\":\"Last " + i + "\"}").andReturn().getResponse().getStatus());

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(tasksOf(event)).isEqualTo(ChecklistService.MAX_TASKS);
    }

    @Test
    void theSuggestedPlanIsAddedOnceWhenAskedTwiceAtOnce() throws Exception {
        String owner = customer();
        long event = createEvent(owner, nextDate(), 50);

        List<Integer> statuses = concurrently(2, i -> postEmpty("/api/events/" + event + "/tasks/suggested", owner)
                .andReturn().getResponse().getStatus());

        assertThat(statuses).containsOnly(200);
        assertThat(tasksOf(event)).isEqualTo(12);
    }
}
