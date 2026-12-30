package com.eventora.demo;

import com.eventora.availability.StudioCalendarService;
import com.eventora.budget.BudgetDtos.BudgetDto;
import com.eventora.budget.BudgetDtos.BudgetPlanRequest;
import com.eventora.budget.BudgetDtos.CategoryDto;
import com.eventora.budget.BudgetDtos.CategoryRequest;
import com.eventora.budget.BudgetDtos.ExpenseDto;
import com.eventora.budget.BudgetDtos.ExpenseRequest;
import com.eventora.budget.BudgetDtos.PaidByRequest;
import com.eventora.budget.BudgetService;
import com.eventora.checklist.ChecklistDtos.TaskDto;
import com.eventora.checklist.ChecklistPlanner;
import com.eventora.checklist.ChecklistService;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.Event;
import com.eventora.event.EventRepository;
import com.eventora.event.MemberRole;
import com.eventora.guest.Dietary;
import com.eventora.guest.GuestDtos.BulkGuestsRequest;
import com.eventora.guest.GuestDtos.GuestDto;
import com.eventora.guest.GuestDtos.GuestRequest;
import com.eventora.guest.GuestDtos.HostReplyRequest;
import com.eventora.guest.GuestDtos.InvitationRequest;
import com.eventora.guest.GuestService;
import com.eventora.guest.RsvpResponse;
import com.eventora.shortlist.ShortlistDtos.AddRequest;
import com.eventora.shortlist.ShortlistDtos.ItemDto;
import com.eventora.shortlist.ShortlistDtos.VoteRequest;
import com.eventora.shortlist.ShortlistService;
import com.eventora.shortlist.Vote;
import com.eventora.team.InviteService;
import com.eventora.team.TeamDtos.InviteRequest;
import com.eventora.team.TeamDtos.MemberDto;
import com.eventora.team.TeamDtos.TeamDto;
import com.eventora.team.TeamService;
import com.eventora.user.CustomerProfile;
import com.eventora.user.CustomerProfileRepository;
import com.eventora.user.Role;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Fills the demo event from {@link DemoBookingSeeder} with DEMO DATA for the planning pages, so
 * each one has something to show:
 * <ul>
 *   <li>a co-planner account ({@code coplanner@eventora.test}) who joined the event as an editor
 *       through an invitation link;</li>
 *   <li>a budget split over the services, and three expenses with who paid;</li>
 *   <li>the suggested checklist, with the steps already taken ticked;</li>
 *   <li>a saved invitation and a guest list with replies, some still waiting;</li>
 *   <li>a shortlist of two options with both planners' votes;</li>
 *   <li>two blocked days on the demo vendor's calendar.</li>
 * </ul>
 * Everything goes through the real services, so the rules are the same as in the app. These rows
 * belong to the demo event (or the demo vendor), which is how the pages mark them as DEMO DATA.
 * No reviews are made up: ratings only come from real completed bookings.
 * <p>
 * Runs after {@link DemoBookingSeeder}, while the demo event exists and the co-planner account
 * does not, so it also fills a demo event made before this seeder existed. If a step fails (for
 * example because the demo event has already happened), nothing is saved and the app still starts.
 */
@Component
@Order(3)
@ConditionalOnProperty(name = "eventora.demo-data.enabled", havingValue = "true")
public class DemoPlanningSeeder implements ApplicationRunner {

    public static final String COPLANNER_EMAIL = "coplanner@eventora.test";
    static final String COPLANNER_NAME = "Demo Co-planner";
    /** Days from today that the demo vendor has blocked. Booking tests use days from 40 on. */
    static final List<Integer> BLOCKED_DAYS_AHEAD = List.of(12, 13);

    private static final Logger log = LoggerFactory.getLogger(DemoPlanningSeeder.class);
    private static final Set<String> STEPS_DONE = Set.of("generic.budget", "generic.guests", "generic.invite");

    private final UserRepository users;
    private final CustomerProfileRepository customerProfiles;
    private final VendorProfileRepository vendorProfiles;
    private final EventRepository events;
    private final TeamService teamService;
    private final InviteService inviteService;
    private final BudgetService budgetService;
    private final ChecklistService checklistService;
    private final GuestService guestService;
    private final ShortlistService shortlistService;
    private final StudioCalendarService studioCalendar;
    private final PasswordEncoder passwordEncoder;
    private final TransactionTemplate transaction;
    private final Clock clock;

    public DemoPlanningSeeder(UserRepository users, CustomerProfileRepository customerProfiles,
                              VendorProfileRepository vendorProfiles, EventRepository events, TeamService teamService,
                              InviteService inviteService, BudgetService budgetService,
                              ChecklistService checklistService, GuestService guestService,
                              ShortlistService shortlistService, StudioCalendarService studioCalendar,
                              PasswordEncoder passwordEncoder, TransactionTemplate transaction, Clock clock) {
        this.users = users;
        this.customerProfiles = customerProfiles;
        this.vendorProfiles = vendorProfiles;
        this.events = events;
        this.teamService = teamService;
        this.inviteService = inviteService;
        this.budgetService = budgetService;
        this.checklistService = checklistService;
        this.guestService = guestService;
        this.shortlistService = shortlistService;
        this.studioCalendar = studioCalendar;
        this.passwordEncoder = passwordEncoder;
        this.transaction = transaction;
        this.clock = clock;
    }

    @Override
    public void run(ApplicationArguments args) {
        User customer = users.findByEmail(DemoDataSeeder.CUSTOMER_EMAIL).orElse(null);
        Event event = customer == null ? null
                : events.findFirstByOwnerIdAndDemoTrueOrderByIdAsc(customer.getId()).orElse(null);
        if (event == null || users.existsByEmail(COPLANNER_EMAIL)) {
            log.debug("Demo planning data not needed");
            return;
        }
        try {
            transaction.executeWithoutResult(status -> seed(customer, event.getId(), event.getEventDate()));
            log.info("Loaded DEMO DATA: a co-planner, budget, checklist, guests and shortlist for \"{}\"", event.getTitle());
        } catch (RuntimeException e) {
            log.warn("Skipped the demo planning data: {}", e.getMessage());
        }
    }

    private void seed(User customer, Long eventId, LocalDate day) {
        Long owner = customer.getId();
        LocalDate today = IndiaTime.today(clock);

        // Planning together: a co-planner joins through the invitation link.
        User coplanner = users.save(demoCustomer());
        customerProfiles.save(new CustomerProfile(coplanner, "Pune"));
        MemberDto invited = teamService.invite(owner, eventId, new InviteRequest(COPLANNER_EMAIL, MemberRole.EDITOR));
        inviteService.accept(coplanner.getId(), invited.inviteToken());
        TeamDto team = teamService.team(owner, eventId);
        Long ownerMember = team.myMemberId();
        Long coplannerMember = team.members().stream()
                .filter(m -> COPLANNER_EMAIL.equalsIgnoreCase(m.email()))
                .map(MemberDto::id)
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("The co-planner did not join"));

        // The budget, split over the services the event needs.
        BudgetDto budget = budgetService.replacePlan(owner, eventId, new BudgetPlanRequest(new BigDecimal("60000"), List.of(
                category("Decoration", "decorators", 10_000),
                category("Cake and desserts", "bakers", 5_000),
                category("Photography", "photographers", 14_000),
                category("Food and drinks", "caterers", 18_000),
                category("Entertainment", "dj-entertainers", 6_000),
                category("Return gifts", "gifts", 4_000),
                category("Venue and other", null, 3_000))));
        Map<String, Long> categoryIds = budget.categories().stream()
                .collect(Collectors.toMap(CategoryDto::name, CategoryDto::id));

        expense(owner, eventId, coplannerMember, new ExpenseRequest("Return gift hampers (25)", new BigDecimal("3750"),
                new BigDecimal("3750"), null, "Sample expense (DEMO DATA).", categoryIds.get("Return gifts")));
        expense(owner, eventId, ownerMember, new ExpenseRequest("Society clubhouse booking", new BigDecimal("2500"),
                new BigDecimal("2500"), null, "Sample expense (DEMO DATA).", categoryIds.get("Venue and other")));
        expense(owner, eventId, ownerMember, new ExpenseRequest("Snacks and juice for the children", new BigDecimal("6000"),
                new BigDecimal("2000"), day.minusDays(3), "Sample expense (DEMO DATA). The rest is due on delivery.",
                categoryIds.get("Food and drinks")));

        // The suggested checklist, with what is already done ticked.
        Set<String> doneTitles = ChecklistPlanner.plan(day, today, List.of(), customer.getPreferredLanguage()).stream()
                .filter(p -> STEPS_DONE.contains(p.step()))
                .map(ChecklistPlanner.Planned::title)
                .collect(Collectors.toSet());
        for (TaskDto task : checklistService.addSuggested(owner, eventId).checklist().tasks()) {
            boolean photographerBooked = task.service() != null && "photographers".equals(task.service().code());
            if (photographerBooked || doneTitles.contains(task.title())) {
                checklistService.setDone(owner, eventId, task.id(), true);
            }
        }

        // The invitation and the guest list, with replies.
        guestService.saveInvitation(owner, eventId, new InvitationRequest("Ananya turns 7!", "festive",
                "Priya and Rahul (demo)", "Join us for games, cake and a magic show. (DEMO DATA: a sample invitation.)",
                "Clubhouse, Green Meadows Society, Pune (fictional)", "Bright colours", day.minusDays(7), true));
        List<GuestDto> guests = guestService.addAll(owner, eventId, new BulkGuestsRequest(List.of(
                guest("Nana and Nani", "Family", 2),
                guest("Rohan Kulkarni's family", "Family", 4),
                guest("Ishaan and parents", "School friends", 3),
                guest("Diya and her mother", "School friends", 2),
                guest("Aarav and parents", "School friends", 3),
                guest("Sara and parents", "School friends", 3),
                guest("Kavya and Vihaan", "Neighbours", 2),
                guest("The Deshpandes", "Neighbours", 4)))).guests();
        Map<String, Long> guestIds = new HashMap<>();
        guests.forEach(g -> guestIds.put(g.name(), g.id()));
        for (String name : List.of("Nana and Nani", "Rohan Kulkarni's family", "Ishaan and parents",
                "Diya and her mother", "Aarav and parents", "Sara and parents", "Kavya and Vihaan")) {
            guestService.setInvited(owner, eventId, guestIds.get(name), true);
        }
        reply(owner, eventId, guestIds.get("Nana and Nani"), RsvpResponse.ATTENDING, 2, Dietary.VEG, null);
        reply(owner, eventId, guestIds.get("Rohan Kulkarni's family"), RsvpResponse.ATTENDING, 4, Dietary.NONE, null);
        reply(owner, eventId, guestIds.get("Ishaan and parents"), RsvpResponse.ATTENDING, 3, Dietary.JAIN, null);
        reply(owner, eventId, guestIds.get("Sara and parents"), RsvpResponse.ATTENDING, 2, Dietary.VEG,
                "Only one parent can come.");
        reply(owner, eventId, guestIds.get("Diya and her mother"), RsvpResponse.DECLINED, null, null,
                "Out of town that weekend.");

        // The shortlist: two options, with both planners' votes.
        VendorProfile dj = vendor("vendor5@eventora.test");
        ItemDto djOption = shortlistService.add(owner, eventId, new AddRequest(dj.getSlug(),
                DemoBookingSeeder.packageId(dj, "Party DJ (4 hours)"), "Kids' songs and party games? (DEMO DATA)"));
        VendorProfile caterer = vendor("vendor2@eventora.test");
        ItemDto snacksOption = shortlistService.add(coplanner.getId(), eventId, new AddRequest(caterer.getSlug(),
                DemoBookingSeeder.packageId(caterer, "Snacks & High Tea"), "Snacks for the parents too. (DEMO DATA)"));
        shortlistService.vote(owner, eventId, djOption.id(), new VoteRequest(Vote.UP));
        shortlistService.vote(coplanner.getId(), eventId, djOption.id(), new VoteRequest(Vote.UP));
        shortlistService.vote(coplanner.getId(), eventId, snacksOption.id(), new VoteRequest(Vote.UP));
        shortlistService.vote(owner, eventId, snacksOption.id(), new VoteRequest(Vote.DOWN));

        // The vendor studio: two days the demo vendor has blocked.
        Long marigold = vendor(DemoDataSeeder.VENDOR_EMAIL).getUser().getId();
        studioCalendar.block(marigold, today.plusDays(BLOCKED_DAYS_AHEAD.get(0)), "Booked outside Eventora (DEMO DATA)");
        studioCalendar.block(marigold, today.plusDays(BLOCKED_DAYS_AHEAD.get(1)), "Travelling (DEMO DATA)");
    }

    private User demoCustomer() {
        User user = new User(COPLANNER_EMAIL, passwordEncoder.encode(DemoDataSeeder.DEMO_PASSWORD), COPLANNER_NAME,
                Role.CUSTOMER);
        user.setDemo(true);
        return user;
    }

    private static CategoryRequest category(String name, String serviceCode, long allocated) {
        return new CategoryRequest(null, name, serviceCode, BigDecimal.valueOf(allocated));
    }

    private void expense(Long owner, Long eventId, Long payerMember, ExpenseRequest request) {
        ExpenseDto added = budgetService.addExpense(owner, eventId, request);
        budgetService.setPayer(owner, eventId, added.id(), new PaidByRequest(payerMember));
    }

    private static GuestRequest guest(String name, String group, int partySize) {
        return new GuestRequest(name, null, null, group, partySize);
    }

    private void reply(Long owner, Long eventId, Long guestId, RsvpResponse response, Integer attendees,
                       Dietary dietary, String note) {
        guestService.recordReply(owner, eventId, guestId, new HostReplyRequest(response, attendees, dietary, note));
    }

    private VendorProfile vendor(String email) {
        User owner = users.findByEmail(email).orElseThrow(() -> new IllegalStateException("Missing demo vendor " + email));
        return vendorProfiles.findByUserId(owner.getId())
                .orElseThrow(() -> new IllegalStateException("Missing vendor profile for " + email));
    }
}
