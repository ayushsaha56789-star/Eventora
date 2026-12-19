package com.eventora.demo;

import com.eventora.catalog.VendorCategory;
import com.eventora.catalog.VendorCategoryRepository;
import com.eventora.user.CustomerProfile;
import com.eventora.user.CustomerProfileRepository;
import com.eventora.user.Role;
import com.eventora.user.User;
import com.eventora.user.UserRepository;
import com.eventora.vendor.PriceUnit;
import com.eventora.vendor.ServiceOffering;
import com.eventora.vendor.ServicePackage;
import com.eventora.vendor.VendorOnboarding;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorProfileRepository;
import com.eventora.vendor.VerificationStatus;
import java.math.BigDecimal;
import java.time.Clock;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loads DEMO DATA: three role accounts and twelve fictional vendors with sample packages, so
 * the app can be tried without setup. Every row is flagged {@code is_demo = true} and the UI
 * labels it. Vendors have no ratings or reviews (those only come from real completed bookings).
 * Runs only when {@code eventora.demo-data.enabled=true} (default in the dev profile, never in
 * prod) and only once: it does nothing if the demo admin account already exists. Runs before
 * {@link DemoBookingSeeder}, which adds a sample event and bookings.
 */
@Component
@Order(1)
@ConditionalOnProperty(name = "eventora.demo-data.enabled", havingValue = "true")
public class DemoDataSeeder implements ApplicationRunner {

    public static final String DEMO_PASSWORD = "Demo@12345";
    public static final String ADMIN_EMAIL = "admin@eventora.test";
    public static final String CUSTOMER_EMAIL = "customer@eventora.test";
    public static final String VENDOR_EMAIL = "vendor@eventora.test";

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

    private final UserRepository users;
    private final CustomerProfileRepository customerProfiles;
    private final VendorProfileRepository vendorProfiles;
    private final VendorCategoryRepository vendorCategories;
    private final VendorOnboarding vendorOnboarding;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;

    public DemoDataSeeder(UserRepository users, CustomerProfileRepository customerProfiles,
                          VendorProfileRepository vendorProfiles, VendorCategoryRepository vendorCategories,
                          VendorOnboarding vendorOnboarding, PasswordEncoder passwordEncoder, Clock clock) {
        this.users = users;
        this.customerProfiles = customerProfiles;
        this.vendorProfiles = vendorProfiles;
        this.vendorCategories = vendorCategories;
        this.vendorOnboarding = vendorOnboarding;
        this.passwordEncoder = passwordEncoder;
        this.clock = clock;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (users.existsByEmail(ADMIN_EMAIL)) {
            log.debug("Demo data already present");
            return;
        }
        String hash = passwordEncoder.encode(DEMO_PASSWORD);

        users.save(demoUser(ADMIN_EMAIL, "Demo Admin", Role.ADMIN, hash));
        User customer = users.save(demoUser(CUSTOMER_EMAIL, "Demo Customer", Role.CUSTOMER, hash));
        customerProfiles.save(new CustomerProfile(customer, "Pune"));

        List<DemoVendor> vendors = demoVendors();
        for (int i = 0; i < vendors.size(); i++) {
            String email = i == 0 ? VENDOR_EMAIL : "vendor" + (i + 1) + "@eventora.test";
            createVendor(vendors.get(i), users.save(demoUser(email, "Demo Vendor " + (i + 1), Role.VENDOR, hash)));
        }
        log.info("Loaded DEMO DATA: {} demo accounts ({} fictional vendors). Demo password: {}", vendors.size() + 2, vendors.size(), DEMO_PASSWORD);
    }

    private User demoUser(String email, String name, Role role, String hash) {
        User user = new User(email, hash, name, role);
        user.setDemo(true);
        return user;
    }

    private void createVendor(DemoVendor spec, User owner) {
        VendorProfile v = vendorOnboarding.createProfile(owner, spec.name(), spec.city(), category(spec.primary()));
        v.setDemo(true);
        v.setTagline(spec.tagline());
        v.setDescription("Fictional demo vendor (DEMO DATA). " + spec.about()
                + " Prices and packages are samples, not real quotes.");
        v.setFeatured(spec.featured());
        v.setCoverImageUrl("/images/services/" + spec.primary() + ".webp");
        spec.areas().forEach(v::addServiceArea);
        spec.extraCategories().forEach(code -> v.getCategories().add(category(code)));
        for (DemoService s : spec.services()) {
            ServiceOffering service = v.addService(category(s.category()), s.title(), s.description());
            for (DemoPackage p : s.packages()) {
                ServicePackage pkg = new ServicePackage(p.name(), BigDecimal.valueOf(p.price()), p.unit());
                pkg.setDescription(p.description());
                pkg.setMinGuests(p.minGuests());
                pkg.setMaxGuests(p.maxGuests());
                pkg.setDurationHours(p.hours() == null ? null : BigDecimal.valueOf(p.hours()));
                pkg.setInclusions(p.inclusions());
                pkg.setDemo(true);
                service.addPackage(pkg);
            }
        }
        if (spec.approved()) {
            v.setVerificationStatus(VerificationStatus.APPROVED);
            v.setVerifiedAt(clock.instant());
        }
        v.refreshStartingPrice();
        vendorProfiles.save(v);
    }

    private VendorCategory category(String code) {
        return vendorCategories.findByCode(code)
                .orElseThrow(() -> new IllegalStateException("Missing vendor category " + code));
    }

    private record DemoVendor(String name, String primary, String city, List<String> areas,
                              List<String> extraCategories, boolean featured, boolean approved, String tagline,
                              String about, List<DemoService> services) {}

    private record DemoService(String category, String title, String description, List<DemoPackage> packages) {}

    private record DemoPackage(String name, long price, PriceUnit unit, Integer minGuests, Integer maxGuests,
                               Double hours, String description, List<String> inclusions) {}

    private static DemoPackage fixed(String name, long price, Integer maxGuests, Double hours, String description,
                                     List<String> inclusions) {
        return new DemoPackage(name, price, PriceUnit.FIXED, null, maxGuests, hours, description, inclusions);
    }

    private static List<DemoVendor> demoVendors() {
        return List.of(
                new DemoVendor("Marigold Moments Decor", "decorators", "Pune", List.of("Mumbai"), List.of("furniture"),
                        true, true, "Floral and balloon décor for every celebration",
                        "Decorates birthdays, haldi, mehendi and wedding stages.",
                        List.of(new DemoService("decorators", "Event decoration", "Theme décor, set-up and removal.", List.of(
                                fixed("Birthday Balloon Setup", 8_500, 50, 3.0, "Balloon décor for a home or banquet party.",
                                        List.of("Balloon arch", "Name backdrop", "Table centrepieces", "Set-up and removal")),
                                fixed("Haldi & Mehendi Decor", 35_000, 150, 5.0, "Marigold-themed décor for daytime functions.",
                                        List.of("Marigold backdrop", "Floor seating décor", "Entrance garlands", "Photo props")),
                                fixed("Wedding Mandap & Stage", 120_000, 500, 10.0, "Fresh-flower mandap and reception stage.",
                                        List.of("Fresh-flower mandap", "Stage backdrop", "Aisle décor", "Accent lighting")))))),
                new DemoVendor("Saffron Table Catering", "caterers", "Mumbai", List.of("Thane", "Navi Mumbai"), List.of(),
                        true, true, "Vegetarian buffets and live counters",
                        "Caters home functions, weddings and office events.",
                        List.of(new DemoService("caterers", "Catering", "Buffet and live-counter catering with service staff.", List.of(
                                new DemoPackage("Classic Veg Buffet", 450, PriceUnit.PER_GUEST, 50, 500, null,
                                        "Two starters, four mains, breads, rice and one dessert.",
                                        List.of("2 starters", "4 main courses", "Breads and rice", "1 dessert", "Service staff")),
                                new DemoPackage("Royal Wedding Feast", 950, PriceUnit.PER_GUEST, 100, 1000, null,
                                        "Multi-cuisine wedding menu with live counters.",
                                        List.of("Welcome drinks", "4 starters", "6 main courses", "2 live counters", "3 desserts")),
                                new DemoPackage("Snacks & High Tea", 250, PriceUnit.PER_GUEST, 30, 300, null,
                                        "Evening snacks with tea and coffee.",
                                        List.of("3 snacks", "Tea and coffee", "1 sweet")))))),
                new DemoVendor("Lumen Lane Studios", "photographers", "Bengaluru", List.of(), List.of(),
                        true, true, "Candid photography and cinematic films",
                        "Covers birthdays, pre-wedding shoots and weddings.",
                        List.of(new DemoService("photographers", "Photography", "Candid and traditional photography.", List.of(
                                        fixed("Event Photography (4 hours)", 12_000, null, 4.0, "One photographer for a 4-hour event.",
                                                List.of("1 photographer", "150+ edited photos", "Online gallery")),
                                        fixed("Pre-wedding Shoot", 40_000, null, 6.0, "Half-day outdoor shoot at one location.",
                                                List.of("2 outfits", "1 location", "40 retouched photos", "1-minute teaser")))),
                                new DemoService("videographers", "Event films", "Wedding films and highlight reels.", List.of(
                                        fixed("Wedding Photo + Film", 65_000, null, 16.0, "Photo and video coverage of the main day.",
                                                List.of("2 photographers", "1 videographer", "Highlight film", "Edited album photos")))))),
                new DemoVendor("The Banyan Courtyard", "venues", "Jaipur", List.of(), List.of(),
                        true, true, "Heritage courtyard and lawn venue",
                        "An open courtyard and a garden lawn for functions and weddings.",
                        List.of(new DemoService("venues", "Venue hire", "Courtyard and lawn hire.", List.of(
                                new DemoPackage("Full-day Courtyard Hire", 85_000, PriceUnit.PER_DAY, 100, 600, 12.0,
                                        "Courtyard, lawn and two changing rooms for the day.",
                                        List.of("Courtyard and lawn", "2 changing rooms", "Basic lighting", "Parking")),
                                fixed("Evening Lawn (5 hours)", 45_000, 250, 5.0, "Lawn hire for an evening function.",
                                        List.of("Garden lawn", "Basic lighting", "1 changing room")))))),
                new DemoVendor("Beat Bazaar DJs", "dj-entertainers", "Delhi", List.of("Gurugram", "Noida"), List.of("sound-lighting"),
                        true, true, "DJs, dhol and dance-floor sound",
                        "Plays birthdays, sangeets and college events.",
                        List.of(new DemoService("dj-entertainers", "DJ and entertainment", "DJ with sound system and lights.", List.of(
                                fixed("Party DJ (4 hours)", 15_000, 200, 4.0, "DJ with speakers and basic lights.",
                                        List.of("DJ", "2 speakers", "Basic dance-floor lights")),
                                fixed("Sangeet DJ + Dhol", 38_000, 400, 5.0, "DJ with two dhol players for a sangeet.",
                                        List.of("DJ", "2 dhol players", "Line-array sound", "Moving-head lights")),
                                new DemoPackage("Extra hour", 3_000, PriceUnit.PER_HOUR, null, null, 1.0,
                                        "Extend any package by one hour.", List.of("DJ and existing set-up")))))),
                new DemoVendor("Blush & Brush Studio", "makeup-artists", "Hyderabad", List.of(), List.of(),
                        true, true, "Bridal and party makeup",
                        "Makeup and hair styling for brides, families and guests.",
                        List.of(new DemoService("makeup-artists", "Makeup and hair", "Makeup with basic hair styling.", List.of(
                                fixed("Party Makeup", 4_500, null, 1.5, "Makeup and hair for one person.",
                                        List.of("Makeup", "Hair styling", "Lashes")),
                                fixed("Bridal Makeup (HD)", 28_000, null, 4.0, "HD bridal makeup with draping.",
                                        List.of("HD makeup", "Hair styling", "Saree or lehenga draping", "Trial session")))))),
                new DemoVendor("Sugarloom Bakehouse", "bakers", "Pune", List.of(), List.of(),
                        false, true, "Custom cakes and dessert tables",
                        "Bakes theme cakes and dessert tables.",
                        List.of(new DemoService("bakers", "Cakes and desserts", "Custom cakes, eggless options available.", List.of(
                                fixed("Designer Birthday Cake (2 kg)", 3_200, null, null, "A themed 2 kg cake.",
                                        List.of("2 kg cake", "Theme topper", "Eggless option")),
                                fixed("Three-tier Celebration Cake", 12_500, null, null, "A three-tier cake for big celebrations.",
                                        List.of("3 tiers (about 6 kg)", "Fondant finish", "Delivery in city")))))),
                new DemoVendor("Reel Story Films", "videographers", "Mumbai", List.of(), List.of(),
                        false, true, "Wedding films and event highlight reels",
                        "Shoots highlight films and full wedding documentaries.",
                        List.of(new DemoService("videographers", "Videography", "Event and wedding films.", List.of(
                                fixed("Highlight Film", 25_000, null, 6.0, "A 3–5 minute highlight film of one event.",
                                        List.of("1 videographer", "3–5 minute film", "Licensed music")),
                                fixed("Wedding Documentary", 90_000, null, 24.0, "Full coverage of a two-day wedding.",
                                        List.of("2 videographers", "Drone shots where allowed", "Highlight film", "Full-length film")))))),
                new DemoVendor("Inkwell Invites", "invitations", "Ahmedabad", List.of(), List.of(),
                        false, true, "Digital and printed invitations",
                        "Designs digital e-invites and printed cards.",
                        List.of(new DemoService("invitations", "Invitation design", "Digital and printed invitation design.", List.of(
                                fixed("Digital Invite Pack", 2_500, null, null, "An e-invite image and a short video invite.",
                                        List.of("1 e-invite design", "1 video invite", "2 revisions")),
                                fixed("Printed Invitations (100 cards)", 9_000, null, null, "100 printed cards with envelopes.",
                                        List.of("Custom design", "100 printed cards", "Envelopes")))))),
                new DemoVendor("Northstar Event Planners", "event-planners", "Delhi", List.of(), List.of("decorators"),
                        true, true, "End-to-end event planning",
                        "Plans and coordinates weddings, launches and office events.",
                        List.of(new DemoService("event-planners", "Event planning", "Planning, vendor coordination and on-day management.", List.of(
                                fixed("Full Event Planning", 60_000, 500, null, "Planning from concept to the event day.",
                                        List.of("Concept and theme", "Vendor coordination", "Run sheet", "On-day team of 3")),
                                fixed("Day-of Coordination", 18_000, 300, 12.0, "A coordinator team on the event day only.",
                                        List.of("On-day team of 2", "Vendor check-ins", "Timeline management")))))),
                new DemoVendor("Glow Grid Sound & Light", "sound-lighting", "Chennai", List.of(), List.of(),
                        false, true, "Stage sound and lighting rigs",
                        "Supplies sound, stage lighting and technicians.",
                        List.of(new DemoService("sound-lighting", "Sound and lighting", "Sound systems, lights and technicians.", List.of(
                                new DemoPackage("Concert Sound & Light Rig", 30_000, PriceUnit.PER_DAY, null, 1000, null,
                                        "Line-array sound, stage lights and two technicians.",
                                        List.of("Line-array sound", "Stage lighting", "2 technicians")),
                                fixed("Basic PA System", 6_000, 150, 6.0, "Speakers and microphones for a small function.",
                                        List.of("2 speakers", "2 wireless microphones", "1 technician")))))),
                new DemoVendor("Petal Path Florals", "decorators", "Kolkata", List.of(), List.of(),
                        false, false, "Fresh-flower décor",
                        "Awaiting admin verification, so it is not shown in search.",
                        List.of(new DemoService("decorators", "Floral décor", "Fresh-flower entrances and stages.", List.of(
                                fixed("Floral Entrance Arch", 15_000, null, 3.0, "A fresh-flower entrance arch.",
                                        List.of("Fresh-flower arch", "Set-up and removal")))))));
    }
}
