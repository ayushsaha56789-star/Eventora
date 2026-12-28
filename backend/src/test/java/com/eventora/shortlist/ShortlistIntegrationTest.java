package com.eventora.shortlist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eventora.event.EventStatus;
import com.eventora.team.TeamTestSupport;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/** The event's shared shortlist: who adds, who votes, who removes, and the limits. */
class ShortlistIntegrationTest extends TeamTestSupport {

    @Autowired
    private DataSource dataSource;

    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
    }

    private static String url(long event) {
        return "/api/events/" + event + "/shortlist";
    }

    private ResultActions add(String auth, long event, String slug, Long packageId, String note) throws Exception {
        StringBuilder json = new StringBuilder("{\"vendorSlug\":\"").append(slug).append('"');
        if (packageId != null) {
            json.append(",\"packageId\":").append(packageId);
        }
        if (note != null) {
            json.append(",\"note\":\"").append(note).append('"');
        }
        return postJson(url(event), auth, json.append('}').toString());
    }

    private long added(String auth, long event, String slug, Long packageId) throws Exception {
        return longAt(add(auth, event, slug, packageId, null).andExpect(status().isCreated()), "$.data.id");
    }

    private ResultActions vote(String auth, long event, long item, String vote) throws Exception {
        return postJson(url(event) + "/" + item + "/vote", auth,
                vote == null ? "{\"vote\":null}" : "{\"vote\":\"" + vote + "\"}");
    }

    private long myMemberId(Person who, long event) throws Exception {
        return longAt(getAs("/api/events/" + event + "/members", who.auth()).andExpect(status().isOk()),
                "$.data.myMemberId");
    }

    /** A service of the vendor's, to hang test packages on. */
    private long serviceOf(String slug) {
        return jdbc.queryForObject("""
                select s.id from services s join vendor_profiles v on v.id = s.vendor_profile_id
                where v.slug = ? order by s.id limit 1
                """, Long.class, slug);
    }

    /** A package made for this test only; {@code active} false keeps it out of every public list. */
    private long testPackage(long serviceId, boolean active) {
        return jdbc.queryForObject("""
                insert into service_packages (service_id, name, price, active)
                values (?, ?, 5000, ?) returning id
                """, Long.class, serviceId, "Test package " + UUID.randomUUID(), active);
    }

    // ------------------------------------------------------------------ adding and voting

    @Test
    void theTeamPutsOptionsForwardAndVotesOnThem() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        Person ravi = person("Ravi Iyer");
        long event = eventOf(owner);
        long ashaId = join(owner, event, asha, "EDITOR");
        long raviId = join(owner, event, ravi, "VIEWER");

        getAs(url(event), ravi.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eventId").value(event))
                .andExpect(jsonPath("$.data.canAdd").value(false))
                .andExpect(jsonPath("$.data.canVote").value(true))
                .andExpect(jsonPath("$.data.limit").value(ShortlistService.MAX_ITEMS))
                .andExpect(jsonPath("$.data.items", hasSize(0)));
        getAs(url(event), owner.auth()).andExpect(jsonPath("$.data.canAdd").value(true));

        // The vendor in general, with a note (trimmed).
        var general = add(owner.auth(), event, MARIGOLD, null, "  Lovely balloon work  ")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").value("Added to the shortlist."))
                .andExpect(jsonPath("$.data.vendor.slug").value(MARIGOLD))
                .andExpect(jsonPath("$.data.vendor.businessName").isNotEmpty())
                .andExpect(jsonPath("$.data.vendor.city").value("Pune"))
                .andExpect(jsonPath("$.data.vendor.primaryCategory").isMap())
                .andExpect(jsonPath("$.data.package").value(nullValue()))
                .andExpect(jsonPath("$.data.note").value("Lovely balloon work"))
                .andExpect(jsonPath("$.data.addedBy.memberId").value(myMemberId(owner, event)))
                .andExpect(jsonPath("$.data.addedBy.name").value("Neha Kapoor"))
                .andExpect(jsonPath("$.data.addedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.up").value(0))
                .andExpect(jsonPath("$.data.down").value(0))
                .andExpect(jsonPath("$.data.myVote").value(nullValue()))
                .andExpect(jsonPath("$.data.votes", hasSize(0)))
                .andExpect(jsonPath("$.data.available").value(true))
                .andExpect(jsonPath("$.data.canRemove").value(true));
        long generalId = longAt(general, "$.data.id");

        // One of the vendor's packages, put forward by an editor.
        long balloons = packageId(MARIGOLD, "Birthday Balloon Setup");
        long packageItem = longAt(add(asha.auth(), event, MARIGOLD, balloons, null)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.package.id").value(balloons))
                .andExpect(jsonPath("$.data.package.name").value("Birthday Balloon Setup"))
                .andExpect(jsonPath("$.data.package.price").isNumber())
                .andExpect(jsonPath("$.data.package.priceUnit").isNotEmpty())
                .andExpect(jsonPath("$.data.note").value(nullValue()))
                .andExpect(jsonPath("$.data.addedBy.memberId").value(ashaId))
                .andExpect(jsonPath("$.data.addedBy.name").value("Asha Rao")), "$.data.id");

        // Each option is on the list once; a package must be on offer and the vendor's own.
        add(owner.auth(), event, MARIGOLD, null, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("SHORTLIST_DUPLICATE"));
        add(owner.auth(), event, MARIGOLD, balloons, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("SHORTLIST_DUPLICATE"));
        add(owner.auth(), event, MARIGOLD, packageId(SAFFRON, "Snacks & High Tea"), null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("PACKAGE_NOT_OF_VENDOR"));
        add(owner.auth(), event, MARIGOLD, 999_999_999L, null).andExpect(status().isNotFound());
        add(owner.auth(), event, PETAL_PATH, null, null).andExpect(status().isNotFound());
        add(owner.auth(), event, "no-such-vendor", null, null).andExpect(status().isNotFound());

        // A viewer votes but doesn't add.
        add(ravi.auth(), event, SAFFRON, null, null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("EVENT_READ_ONLY"));

        add(owner.auth(), event, " ", null, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.vendorSlug").isNotEmpty());
        add(owner.auth(), event, SAFFRON, -1L, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.packageId").isNotEmpty());
        add(owner.auth(), event, SAFFRON, null, "x".repeat(301)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.note").isNotEmpty());

        // Votes: counts, names, and the voter's own vote.
        vote(owner.auth(), event, generalId, "UP").andExpect(status().isOk());
        vote(asha.auth(), event, generalId, "UP").andExpect(status().isOk());
        vote(ravi.auth(), event, generalId, "DOWN")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.up").value(2))
                .andExpect(jsonPath("$.data.down").value(1))
                .andExpect(jsonPath("$.data.myVote").value("DOWN"))
                .andExpect(jsonPath("$.data.votes", hasSize(3)))
                .andExpect(jsonPath("$.data.votes[2].memberId").value(raviId))
                .andExpect(jsonPath("$.data.votes[2].name").value("Ravi Iyer"))
                .andExpect(jsonPath("$.data.votes[2].you").value(true))
                .andExpect(jsonPath("$.data.votes[0].name").value("Neha Kapoor"))
                .andExpect(jsonPath("$.data.votes[0].you").value(false))
                .andExpect(jsonPath("$.data.canRemove").value(false));

        // The same vote again changes nothing; a new one replaces it; null takes it back.
        vote(ravi.auth(), event, generalId, "DOWN")
                .andExpect(jsonPath("$.data.up").value(2))
                .andExpect(jsonPath("$.data.down").value(1));
        vote(ravi.auth(), event, generalId, "UP")
                .andExpect(jsonPath("$.data.up").value(3))
                .andExpect(jsonPath("$.data.down").value(0))
                .andExpect(jsonPath("$.data.votes", hasSize(3)));
        vote(ravi.auth(), event, generalId, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.up").value(2))
                .andExpect(jsonPath("$.data.myVote").value(nullValue()))
                .andExpect(jsonPath("$.data.votes", hasSize(2)));
        vote(ravi.auth(), event, generalId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.votes", hasSize(2)));
        vote(ravi.auth(), event, generalId, "MAYBE").andExpect(status().isBadRequest());

        // Everyone sees the same list, in the order it was put together, with their own vote.
        getAs(url(event), asha.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(2)))
                .andExpect(jsonPath("$.data.items[0].id").value(generalId))
                .andExpect(jsonPath("$.data.items[0].up").value(2))
                .andExpect(jsonPath("$.data.items[0].myVote").value("UP"))
                .andExpect(jsonPath("$.data.items[1].id").value(packageItem))
                .andExpect(jsonPath("$.data.items[1].votes", hasSize(0)))
                .andExpect(jsonPath("$.data.items[*].canRemove", everyItem(is(true))));

        // Outsiders see nothing, and an option belongs to its own event only.
        Person stranger = person("Stranger");
        getAs(url(event), stranger.auth()).andExpect(status().isNotFound());
        vote(stranger.auth(), event, generalId, "UP").andExpect(status().isNotFound());
        add(stranger.auth(), event, SAFFRON, null, null).andExpect(status().isNotFound());
        long otherEvent = eventOf(owner);
        vote(owner.auth(), otherEvent, generalId, "UP").andExpect(status().isNotFound());
        deleteAs(url(otherEvent) + "/" + generalId, owner.auth()).andExpect(status().isNotFound());
        vote(owner.auth(), event, 999_999_999L, "UP").andExpect(status().isNotFound());

        // Vendors and visitors are not customers on this event.
        getAs(url(event), vendor(MARIGOLD_LOGIN)).andExpect(status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(url(event)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void whoCanRemoveAnOption() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        Person kiran = person("Kiran Shah");
        long event = eventOf(owner);
        long ashaId = join(owner, event, asha, "EDITOR");
        join(owner, event, kiran, "EDITOR");

        long ashas = added(asha.auth(), event, MARIGOLD, null);
        long owners = added(owner.auth(), event, SAFFRON, null);
        long another = added(owner.auth(), event, LUMEN, null);

        // Asha becomes a viewer: she can still take back the option she put forward, and only that one.
        patchJson("/api/events/" + event + "/members/" + ashaId, owner.auth(), "{\"role\":\"VIEWER\"}")
                .andExpect(status().isOk());
        getAs(url(event), asha.auth())
                .andExpect(jsonPath("$.data.canAdd").value(false))
                .andExpect(jsonPath("$.data.items[0].canRemove").value(true))
                .andExpect(jsonPath("$.data.items[1].canRemove").value(false))
                .andExpect(jsonPath("$.data.items[2].canRemove").value(false));
        deleteAs(url(event) + "/" + owners, asha.auth()).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("EVENT_READ_ONLY"));
        deleteAs(url(event) + "/" + ashas, asha.auth()).andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Removed from the shortlist."));

        // Editors and the owner remove any option.
        deleteAs(url(event) + "/" + owners, kiran.auth()).andExpect(status().isOk());
        deleteAs(url(event) + "/" + another, owner.auth()).andExpect(status().isOk());
        deleteAs(url(event) + "/" + another, owner.auth()).andExpect(status().isNotFound());

        getAs(url(event), owner.auth()).andExpect(jsonPath("$.data.items", hasSize(0)));
    }

    // ------------------------------------------------------------------ at the same moment

    @Test
    void votesAndAddsAtTheSameMomentKeepOneRowEach() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        Person ravi = person("Ravi Iyer");
        long event = eventOf(owner);
        join(owner, event, asha, "EDITOR");
        long raviId = join(owner, event, ravi, "VIEWER");
        long item = added(owner.auth(), event, MARIGOLD, null);

        // Three people vote at once: three votes.
        List<Person> voters = List.of(owner, asha, ravi);
        assertThat(concurrently(3, i -> vote(voters.get(i).auth(), event, item, "UP")
                .andReturn().getResponse().getStatus())).containsOnly(200);
        getAs(url(event), owner.auth()).andExpect(jsonPath("$.data.items[0].up").value(3));

        // One person sends eight votes at once: still one vote of theirs.
        assertThat(concurrently(8, i -> vote(ravi.auth(), event, item, i % 2 == 0 ? "UP" : "DOWN")
                .andReturn().getResponse().getStatus())).containsOnly(200);
        assertThat(jdbc.queryForObject("select count(*) from shortlist_votes where shortlist_item_id = ? and member_id = ?",
                Integer.class, item, raviId)).isEqualTo(1);
        getAs(url(event), owner.auth()).andExpect(jsonPath("$.data.items[0].votes", hasSize(3)));

        // Two editors add the same option at once: one gets it on the list, the other is told it's there.
        List<Integer> statuses = concurrently(2, i -> add((i == 0 ? owner : asha).auth(), event, SAFFRON, null, null)
                .andReturn().getResponse().getStatus());
        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        getAs(url(event), owner.auth()).andExpect(jsonPath("$.data.items", hasSize(2)));
    }

    // ------------------------------------------------------------------ what's on offer, and the limit

    @Test
    void anOptionNoLongerOfferedStaysOnTheListWithoutVotes() throws Exception {
        Person owner = person("Neha Kapoor");
        long event = eventOf(owner);
        long service = serviceOf(MARIGOLD);
        long offered = testPackage(service, true);
        long paused = testPackage(service, false);
        try {
            long item = longAt(add(owner.auth(), event, MARIGOLD, offered, null)
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.data.available").value(true)), "$.data.id");
            vote(owner.auth(), event, item, "UP").andExpect(status().isOk());

            // A paused package can't be put forward.
            add(owner.auth(), event, MARIGOLD, paused, null).andExpect(status().isNotFound());

            // The vendor pauses the package that's already on the list.
            jdbc.update("update service_packages set active = false where id = ?", offered);
            getAs(url(event), owner.auth())
                    .andExpect(jsonPath("$.data.items[0].available").value(false))
                    .andExpect(jsonPath("$.data.items[0].up").value(1))
                    .andExpect(jsonPath("$.data.items[0].canRemove").value(true));
            vote(owner.auth(), event, item, "DOWN").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error.code").value("SHORTLIST_UNAVAILABLE"));
            deleteAs(url(event) + "/" + item, owner.auth()).andExpect(status().isOk());
        } finally {
            jdbc.update("delete from service_packages where id in (?, ?)", offered, paused);
        }
    }

    @Test
    void aPackageThatIsDeletedTakesItsOptionWithIt() throws Exception {
        Person owner = person("Neha Kapoor");
        long event = eventOf(owner);
        long pkg = testPackage(serviceOf(MARIGOLD), true);
        long item;
        try {
            item = added(owner.auth(), event, MARIGOLD, pkg);
            vote(owner.auth(), event, item, "UP").andExpect(status().isOk());
        } finally {
            jdbc.update("delete from service_packages where id = ?", pkg);
        }
        getAs(url(event), owner.auth()).andExpect(jsonPath("$.data.items", hasSize(0)));
        vote(owner.auth(), event, item, "UP").andExpect(status().isNotFound());
    }

    @Test
    void theListHasRoomForFiftyOptions() throws Exception {
        Person owner = person("Neha Kapoor");
        long event = eventOf(owner);
        long ownerId = myMemberId(owner, event);
        long vendor = jdbc.queryForObject("select id from vendor_profiles where slug = ?", Long.class, MARIGOLD);
        long service = serviceOf(MARIGOLD);
        List<Long> fillers = new java.util.ArrayList<>();
        try {
            for (int i = 0; i < ShortlistService.MAX_ITEMS - 1; i++) {
                long pkg = testPackage(service, false);
                fillers.add(pkg);
                jdbc.update("""
                        insert into shortlist_items (event_id, vendor_profile_id, package_id, added_by_member_id, added_by_name)
                        values (?, ?, ?, ?, 'Neha Kapoor')
                        """, event, vendor, pkg, ownerId);
            }
            // The fiftieth fits; the fifty-first doesn't.
            added(owner.auth(), event, MARIGOLD, null);
            add(owner.auth(), event, SAFFRON, null, null).andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error.code").value("SHORTLIST_LIMIT"));
            getAs(url(event), owner.auth())
                    .andExpect(jsonPath("$.data.items", hasSize(ShortlistService.MAX_ITEMS)))
                    .andExpect(jsonPath("$.data.items[0].available").value(false));
        } finally {
            for (long pkg : fillers) {
                jdbc.update("delete from service_packages where id = ?", pkg);
            }
        }
        // Removing options makes room again (the fillers went with their packages).
        added(owner.auth(), event, SAFFRON, null);
    }

    // ------------------------------------------------------------------ people leaving, closed events

    @Test
    void someoneWhoLeavesTakesTheirVotesButTheirOptionsStay() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        Person ravi = person("Ravi Iyer");
        long event = eventOf(owner);
        long ashaId = join(owner, event, asha, "EDITOR");
        long raviId = join(owner, event, ravi, "VIEWER");

        long item = added(asha.auth(), event, MARIGOLD, null);
        vote(asha.auth(), event, item, "UP").andExpect(status().isOk());
        vote(ravi.auth(), event, item, "DOWN").andExpect(status().isOk());
        vote(owner.auth(), event, item, "UP").andExpect(status().isOk());

        // Asha leaves; the owner removes Ravi.
        deleteAs("/api/events/" + event + "/members/" + ashaId, asha.auth()).andExpect(status().isOk());
        deleteAs("/api/events/" + event + "/members/" + raviId, owner.auth()).andExpect(status().isOk());

        getAs(url(event), owner.auth())
                .andExpect(jsonPath("$.data.items", hasSize(1)))
                .andExpect(jsonPath("$.data.items[0].addedBy.memberId").value(ashaId))
                .andExpect(jsonPath("$.data.items[0].addedBy.name").value("Asha Rao"))
                .andExpect(jsonPath("$.data.items[0].up").value(1))
                .andExpect(jsonPath("$.data.items[0].down").value(0))
                .andExpect(jsonPath("$.data.items[0].votes", hasSize(1)))
                .andExpect(jsonPath("$.data.items[0].votes[0].name").value("Neha Kapoor"));
        getAs(url(event), asha.auth()).andExpect(status().isNotFound());

        // Asha comes back as a new member: the option she added before isn't hers to remove as a viewer.
        join(owner, event, asha, "VIEWER");
        getAs(url(event), asha.auth()).andExpect(jsonPath("$.data.items[0].canRemove").value(false));
    }

    @Test
    void nothingChangesOnceTheEventIsClosed() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        long event = eventOf(owner);
        join(owner, event, asha, "EDITOR");
        long item = added(owner.auth(), event, MARIGOLD, null);
        vote(asha.auth(), event, item, "UP").andExpect(status().isOk());

        close(event, EventStatus.COMPLETED);

        getAs(url(event), asha.auth())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.canAdd").value(false))
                .andExpect(jsonPath("$.data.canVote").value(false))
                .andExpect(jsonPath("$.data.items[0].up").value(1))
                .andExpect(jsonPath("$.data.items[0].canRemove").value(false));
        add(owner.auth(), event, SAFFRON, null, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
        vote(asha.auth(), event, item, "DOWN").andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
        deleteAs(url(event) + "/" + item, owner.auth()).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("EVENT_CLOSED"));
    }

    @Test
    void deletingAnEventTakesItsTeamAndShortlistWithIt() throws Exception {
        Person owner = person("Neha Kapoor");
        Person asha = person("Asha Rao");
        long event = eventOf(owner);
        long ashaId = join(owner, event, asha, "EDITOR");
        invite(owner, event, uniqueEmail("pending"), "VIEWER");
        long item = added(asha.auth(), event, MARIGOLD, null);
        vote(asha.auth(), event, item, "UP").andExpect(status().isOk());
        long expense = longAt(postJson("/api/events/" + event + "/expenses", owner.auth(),
                "{\"title\":\"Cake\",\"amount\":2500}").andExpect(status().isCreated()), "$.data.id");
        putJson("/api/events/" + event + "/expenses/" + expense + "/paid-by", owner.auth(),
                "{\"memberId\":" + ashaId + "}").andExpect(status().isOk());

        // Only the owner deletes it.
        deleteAs("/api/events/" + event, asha.auth()).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("EVENT_OWNER_ONLY"));
        deleteAs("/api/events/" + event, owner.auth()).andExpect(status().isOk());

        Map<String, Object> left = jdbc.queryForMap("""
                select (select count(*) from event_members where event_id = ?) as members,
                       (select count(*) from shortlist_items where event_id = ?) as items,
                       (select count(*) from shortlist_votes where shortlist_item_id = ?) as votes,
                       (select count(*) from expenses where event_id = ?) as expenses
                """, event, event, item, event);
        assertThat(left).containsEntry("members", 0L).containsEntry("items", 0L)
                .containsEntry("votes", 0L).containsEntry("expenses", 0L);
        getAs(url(event), owner.auth()).andExpect(status().isNotFound());
    }

    @Test
    void theResponseUsesTheFieldNamesTheAppReads() throws Exception {
        Person owner = person("Neha Kapoor");
        long event = eventOf(owner);
        var result = add(owner.auth(), event, MARIGOLD, packageId(MARIGOLD, "Birthday Balloon Setup"), null)
                .andExpect(status().isCreated());
        Map<String, Object> item = JsonPath.read(body(result), "$.data");
        assertThat(item).containsOnlyKeys("id", "vendor", "package", "note", "addedBy", "addedAt", "up", "down",
                "myVote", "votes", "available", "canRemove");
        Map<String, Object> vendor = JsonPath.read(body(result), "$.data.vendor");
        assertThat(vendor).containsOnlyKeys("slug", "businessName", "city", "primaryCategory", "ratingAvg",
                "reviewCount", "coverImageUrl", "demo");
        Map<String, Object> pkg = JsonPath.read(body(result), "$.data.package");
        assertThat(pkg).containsOnlyKeys("id", "name", "price", "priceUnit", "demo");
    }
}
