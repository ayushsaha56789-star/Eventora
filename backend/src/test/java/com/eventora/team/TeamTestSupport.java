package com.eventora.team;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.booking.BookingTestSupport;
import com.eventora.event.EventRepository;
import com.eventora.event.EventStatus;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Helpers for planning-together tests: people with their own names, invitations, and the
 * invitation link called from the test's own client address (the link is limited per address).
 */
public abstract class TeamTestSupport extends BookingTestSupport {

    private static final AtomicInteger NEXT_ADDRESS = new AtomicInteger(1);

    /** Each test calls the invitation link from its own address, so the per-address limit can't leak. */
    protected final String address = "192.0.2." + NEXT_ADDRESS.getAndIncrement();

    @Autowired
    protected EventRepository events;

    public record Person(String email, String auth, String name) {
    }

    public record Invite(long memberId, String token) {
    }

    /** Registers a customer with this name. */
    protected Person person(String name) throws Exception {
        String email = uniqueEmail("team");
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountType":"CUSTOMER","fullName":"%s","email":"%s","password":"Passw0rd!","city":"Pune"}
                        """.formatted(name, email)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return new Person(email, bearer(JsonPath.read(body, "$.data.accessToken")), name);
    }

    /** A new event of {@code owner}'s, on a day no other test uses. */
    protected long eventOf(Person owner) throws Exception {
        return createEvent(owner.auth(), nextDate(), 60);
    }

    protected ResultActions inviteCall(String auth, long event, String email, String role) throws Exception {
        return postJson("/api/events/" + event + "/members", auth,
                "{\"email\":\"%s\",\"role\":\"%s\"}".formatted(email, role));
    }

    protected Invite invite(Person owner, long event, String email, String role) throws Exception {
        ResultActions result = inviteCall(owner.auth(), event, email, role).andExpect(status().isCreated());
        return new Invite(((Number) JsonPath.read(body(result), "$.data.id")).longValue(),
                JsonPath.read(body(result), "$.data.inviteToken"));
    }

    /** Invites the person and has them accept; returns their member id. */
    protected long join(Person owner, long event, Person who, String role) throws Exception {
        Invite invite = invite(owner, event, who.email(), role);
        accept(invite.token(), who.auth()).andExpect(status().isOk());
        return invite.memberId();
    }

    protected ResultActions preview(String token) throws Exception {
        return mvc.perform(fromAddress(get("/api/events/invites/" + token)));
    }

    protected ResultActions accept(String token, String auth) throws Exception {
        MockHttpServletRequestBuilder request = post("/api/events/invites/" + token + "/accept");
        if (auth != null) {
            request.header(HttpHeaders.AUTHORIZATION, auth);
        }
        return mvc.perform(fromAddress(request));
    }

    protected ResultActions decline(String token) throws Exception {
        return mvc.perform(fromAddress(post("/api/events/invites/" + token + "/decline")));
    }

    private MockHttpServletRequestBuilder fromAddress(MockHttpServletRequestBuilder request) {
        return request.with(r -> {
            r.setRemoteAddr(address);
            return r;
        });
    }

    protected ResultActions patchJson(String url, String auth, String json) throws Exception {
        return mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions putJson(String url, String auth, String json) throws Exception {
        return mvc.perform(put(url).header(HttpHeaders.AUTHORIZATION, auth)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions deleteAs(String url, String auth) throws Exception {
        return mvc.perform(delete(url).header(HttpHeaders.AUTHORIZATION, auth));
    }

    protected static String body(ResultActions result) throws Exception {
        return result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    protected static long longAt(ResultActions result, String path) throws Exception {
        return ((Number) JsonPath.read(body(result), path)).longValue();
    }

    /** Cancels or completes the event directly, as the scheduler or the owner would. */
    protected void close(long event, EventStatus status) {
        var e = events.findById(event).orElseThrow();
        e.setStatus(status);
        events.save(e);
    }

    protected interface Call {
        int run(int index) throws Exception;
    }

    /** Runs {@code count} calls released at the same moment, and returns their HTTP statuses. */
    protected static List<Integer> concurrently(int count, Call call) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(count);
        try {
            CountDownLatch ready = new CountDownLatch(count);
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Integer>> futures = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                int index = i;
                Callable<Integer> task = () -> {
                    ready.countDown();
                    go.await();
                    return call.run(index);
                };
                futures.add(pool.submit(task));
            }
            ready.await();
            go.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : futures) {
                statuses.add(f.get());
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }
}
