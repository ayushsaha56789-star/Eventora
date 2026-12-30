package com.eventora.demo;

import com.eventora.auth.AuthUser;
import com.eventora.booking.BookingDtos.BookingDetailDto;
import com.eventora.booking.BookingDtos.CreateBookingRequest;
import com.eventora.booking.BookingDtos.LineItemRequest;
import com.eventora.booking.BookingDtos.QuotationRequest;
import com.eventora.booking.BookingDtos.RecordPaymentRequest;
import com.eventora.booking.BookingService;
import com.eventora.booking.MessageService;
import com.eventora.booking.PaymentService;
import com.eventora.booking.QuotationService;
import com.eventora.common.time.IndiaTime;
import com.eventora.event.EventDtos.EventDto;
import com.eventora.event.EventDtos.EventRequest;
import com.eventora.event.EventRepository;
import com.eventora.event.EventService;
import com.eventora.payment.PaymentKind;
import com.eventora.payment.PaymentMethod;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.vendor.ServicePackage;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Loads a DEMO DATA event for the demo customer, three weeks ahead in Pune, with one booking in
 * each of three stages:
 * <ul>
 *   <li>Marigold Moments Decor (the {@code vendor@eventora.test} login): a new request (REQUESTED)
 *       with a message from the customer;</li>
 *   <li>Sugarloom Bakehouse: a quotation waiting for the customer (QUOTATION_SENT);</li>
 *   <li>Lumen Lane Studios: confirmed, with a sample advance recorded (ADVANCE_PAID).</li>
 * </ul>
 * Everything goes through the real services, so the state machine, history, notifications and
 * payment totals are the same as for bookings made in the app. Runs after {@link DemoDataSeeder}
 * and only while the demo customer has no events. If a step fails (for example because a demo
 * vendor was suspended), nothing is saved and the app still starts. {@link DemoPlanningSeeder}
 * then fills the event's planning pages.
 */
@Component
@Order(2)
@ConditionalOnProperty(name = "eventora.demo-data.enabled", havingValue = "true")
public class DemoBookingSeeder implements ApplicationRunner {

    static final String EVENT_TITLE = "Ananya's birthday party (demo)";
    static final int DAYS_AHEAD = 21;

    private static final Logger log = LoggerFactory.getLogger(DemoBookingSeeder.class);

    private final UserRepository users;
    private final VendorProfileRepository vendorProfiles;
    private final EventService eventService;
    private final EventRepository events;
    private final BookingService bookingService;
    private final QuotationService quotationService;
    private final PaymentService paymentService;
    private final MessageService messageService;
    private final TransactionTemplate transaction;
    private final Clock clock;

    public DemoBookingSeeder(UserRepository users, VendorProfileRepository vendorProfiles, EventService eventService,
                             EventRepository events, BookingService bookingService, QuotationService quotationService,
                             PaymentService paymentService, MessageService messageService,
                             TransactionTemplate transaction, Clock clock) {
        this.users = users;
        this.vendorProfiles = vendorProfiles;
        this.eventService = eventService;
        this.events = events;
        this.bookingService = bookingService;
        this.quotationService = quotationService;
        this.paymentService = paymentService;
        this.messageService = messageService;
        this.transaction = transaction;
        this.clock = clock;
    }

    @Override
    public void run(ApplicationArguments args) {
        User customer = users.findByEmail(DemoDataSeeder.CUSTOMER_EMAIL).orElse(null);
        if (customer == null || events.countByOwnerId(customer.getId()) > 0) {
            log.debug("Demo bookings not needed");
            return;
        }
        try {
            transaction.executeWithoutResult(status -> seed(customer));
            log.info("Loaded DEMO DATA: one sample event with three bookings for {}", DemoDataSeeder.CUSTOMER_EMAIL);
        } catch (RuntimeException e) {
            log.warn("Skipped the demo bookings: {}", e.getMessage());
        }
    }

    private void seed(User customerUser) {
        AuthUser customer = auth(customerUser);
        LocalDate day = IndiaTime.today(clock).plusDays(DAYS_AHEAD);
        EventDto event = eventService.create(customer.id(), new EventRequest(EVENT_TITLE, "birthday", null,
                "DEMO DATA: a sample event that shows each booking stage.", day, LocalTime.of(17, 0),
                LocalTime.of(22, 0), "Pune", null, 40, new BigDecimal("60000")));
        events.findById(event.id()).orElseThrow().setDemo(true);

        // 1. A new request, waiting for the vendor.
        VendorProfile marigold = vendor(DemoDataSeeder.VENDOR_EMAIL);
        BookingDetailDto decor = bookingService.create(customer, new CreateBookingRequest(event.id(),
                marigold.getSlug(), packageId(marigold, "Birthday Balloon Setup"), LocalTime.of(14, 0),
                LocalTime.of(17, 0), 40, "Pastel colours, please. Set-up before guests arrive at 5 pm."));
        messageService.send(customer, decor.booking().id(),
                "Hi! Can the balloon arch say \"Happy 7th Birthday Ananya\"? (DEMO DATA)");

        // 2. A quotation request; the bakery has sent its quotation.
        VendorProfile sugarloom = vendor("vendor7@eventora.test");
        BookingDetailDto cake = bookingService.create(customer, new CreateBookingRequest(event.id(),
                sugarloom.getSlug(), null, null, null, 40, "A unicorn cake for 40 guests, eggless."));
        quotationService.send(auth(sugarloom.getUser()), cake.booking().id(), new QuotationRequest(
                new BigDecimal("4200"), new BigDecimal("1000"), IndiaTime.today(clock).plusDays(10),
                "Sample quotation (DEMO DATA). Delivery in Pune included.", List.of(
                new LineItemRequest("Unicorn theme cake (2 kg, eggless)", new BigDecimal("3200")),
                new LineItemRequest("12 matching cupcakes", new BigDecimal("1000")))));

        // 3. Quoted, accepted, confirmed, and an advance recorded by the vendor.
        VendorProfile lumen = vendor("vendor3@eventora.test");
        AuthUser lumenUser = auth(lumen.getUser());
        BookingDetailDto photos = bookingService.create(customer, new CreateBookingRequest(event.id(),
                lumen.getSlug(), packageId(lumen, "Event Photography (4 hours)"), LocalTime.of(18, 0),
                LocalTime.of(22, 0), 40, "Candid photos of the cake cutting and games."));
        Long photosId = photos.booking().id();
        BookingDetailDto quoted = quotationService.send(lumenUser, photosId, new QuotationRequest(
                new BigDecimal("13500"), new BigDecimal("3000"), IndiaTime.today(clock).plusDays(7),
                "Sample quotation (DEMO DATA). Includes travel to Pune.", List.of(
                new LineItemRequest("Event Photography (4 hours)", new BigDecimal("12000")),
                new LineItemRequest("Travel to Pune", new BigDecimal("1500")))));
        quotationService.accept(customer, quoted.quotations().getFirst().id());
        bookingService.confirm(lumenUser, photosId);
        paymentService.record(lumenUser, photosId, new RecordPaymentRequest(new BigDecimal("3000"),
                PaymentKind.ADVANCE, PaymentMethod.SIMULATED, "DEMO-0001", "Sample advance (DEMO DATA). No money moved."));
    }

    private VendorProfile vendor(String email) {
        User owner = users.findByEmail(email).orElseThrow(() -> new IllegalStateException("Missing demo vendor " + email));
        return vendorProfiles.findByUserId(owner.getId())
                .orElseThrow(() -> new IllegalStateException("Missing vendor profile for " + email));
    }

    static Long packageId(VendorProfile vendor, String name) {
        return vendor.getServices().stream()
                .flatMap(s -> s.getPackages().stream())
                .filter(p -> p.getName().equals(name))
                .map(ServicePackage::getId)
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Missing demo package " + name));
    }

    private static AuthUser auth(User user) {
        return new AuthUser(user.getId(), user.getEmail(), user.getFullName(), user.getRole());
    }
}
