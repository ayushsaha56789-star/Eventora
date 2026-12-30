package com.eventora.vendor;

import com.eventora.catalog.VendorCategory;
import com.eventora.common.persistence.BaseEntity;
import com.eventora.user.User;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.DynamicUpdate;

/**
 * A vendor's business profile (1:1 with a VENDOR user). Updates write only the columns that
 * changed: the cover, starting price and rating are kept up to date by bulk updates
 * ({@link VendorProfileRepository}), and saving the profile form must not write back older copies.
 */
@Getter
@Setter
@Entity
@DynamicUpdate
@Table(name = "vendor_profiles")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VendorProfile extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "primary_category_id", nullable = false)
    private VendorCategory primaryCategory;

    /** All categories the vendor offers, including the primary one. */
    @ManyToMany
    @JoinTable(name = "vendor_profile_categories",
            joinColumns = @JoinColumn(name = "vendor_profile_id"),
            inverseJoinColumns = @JoinColumn(name = "vendor_category_id"))
    private Set<VendorCategory> categories = new LinkedHashSet<>();

    @OneToMany(mappedBy = "vendorProfile", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("city ASC")
    private List<VendorServiceArea> serviceAreas = new ArrayList<>();

    @OneToMany(mappedBy = "vendorProfile", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id ASC")
    private List<ServiceOffering> services = new ArrayList<>();

    @Column(name = "business_name", nullable = false, length = 120)
    private String businessName;

    @Column(nullable = false, length = 140, unique = true)
    private String slug;

    @Column(length = 160)
    private String tagline;

    @Column(columnDefinition = "text")
    private String description;

    @Column(nullable = false, length = 80)
    private String city;

    @Column(length = 300)
    private String address;

    /**
     * Where the business is, looked up from {@link #address} by the server (geocoding/GeocodingQueue,
     * which writes these four columns itself). Not updatable here: a profile save never overwrites a
     * lookup. Shown only through {@link VendorLocationDto#shownFor}.
     */
    @Setter(AccessLevel.NONE)
    @Column(precision = 9, scale = 6, updatable = false)
    private BigDecimal latitude;

    @Setter(AccessLevel.NONE)
    @Column(precision = 9, scale = 6, updatable = false)
    private BigDecimal longitude;

    /** When {@link #address} was last looked up (found or not). */
    @Setter(AccessLevel.NONE)
    @Column(name = "geocoded_at", updatable = false)
    private Instant geocodedAt;

    /** {@link LocationQuery#hash} of the address and city that were looked up. */
    @Setter(AccessLevel.NONE)
    @Column(name = "geocode_query_hash", length = 64, updatable = false)
    private String geocodeQueryHash;

    /** How the location is shown: {@code AREA} (rounded, the default) or {@code EXACT}, the vendor's choice. */
    @Enumerated(EnumType.STRING)
    @Column(name = "location_precision", nullable = false, length = 10)
    private LocationPrecision locationPrecision = LocationPrecision.AREA;

    @Column(length = 20)
    private String phone;

    @Column(length = 254)
    private String email;

    @Column(length = 300)
    private String website;

    @Column(length = 100)
    private String instagram;

    @Column(name = "years_in_business")
    private Integer yearsInBusiness;

    @Column(name = "starting_price", precision = 12, scale = 2)
    private BigDecimal startingPrice;

    @Enumerated(EnumType.STRING)
    @Column(name = "starting_price_unit", length = 20)
    private PriceUnit startingPriceUnit;

    @Enumerated(EnumType.STRING)
    @Column(name = "verification_status", nullable = false, length = 20)
    private VerificationStatus verificationStatus = VerificationStatus.PENDING;

    @Column(name = "verified_at")
    private Instant verifiedAt;

    @Column(nullable = false)
    private boolean featured;

    /** Average of published reviews; null while there are none. */
    @Column(name = "rating_avg", precision = 3, scale = 2)
    private BigDecimal ratingAvg;

    @Column(name = "review_count", nullable = false)
    private int reviewCount;

    @Column(name = "cover_image_url", length = 300)
    private String coverImageUrl;

    @Column(name = "logo_url", length = 300)
    private String logoUrl;

    @Column(name = "cancellation_policy", columnDefinition = "text")
    private String cancellationPolicy;

    /**
     * Where the vendor takes UPI payments (name@handle, lower case), or null. Shown only to a
     * customer who has a payment due on one of the vendor's bookings. Never set on demo profiles.
     */
    @Column(name = "upi_id", length = 100)
    private String upiId;

    @Column(name = "is_demo", nullable = false)
    private boolean demo;

    @Version
    @Column(nullable = false)
    private long version;

    public VendorProfile(User user, VendorCategory primaryCategory, String businessName, String slug, String city) {
        this.user = user;
        this.primaryCategory = primaryCategory;
        this.businessName = businessName;
        this.slug = slug;
        this.city = city;
        this.categories.add(primaryCategory);
    }

    public void addServiceArea(String areaCity) {
        boolean exists = serviceAreas.stream().anyMatch(a -> a.getCity().equalsIgnoreCase(areaCity));
        if (!exists) {
            serviceAreas.add(new VendorServiceArea(this, areaCity));
        }
    }

    public ServiceOffering addService(VendorCategory category, String title, String serviceDescription) {
        ServiceOffering service = new ServiceOffering(this, category, title, serviceDescription);
        services.add(service);
        categories.add(category);
        return service;
    }

    public boolean isApproved() {
        return verificationStatus == VerificationStatus.APPROVED;
    }

    /**
     * Shown to customers: approved, and the vendor's account is not suspended. Suspending the
     * account hides the listing at once, without changing its approval.
     */
    public boolean isListed() {
        return isApproved() && !user.isSuspended();
    }

    /** Recalculates {@link #startingPrice} from the lowest active package price. */
    public void refreshStartingPrice() {
        services.stream()
                .filter(ServiceOffering::isActive)
                .flatMap(s -> s.getPackages().stream())
                .filter(ServicePackage::isActive)
                .min((a, b) -> a.getPrice().compareTo(b.getPrice()))
                .ifPresentOrElse(cheapest -> {
                    startingPrice = cheapest.getPrice();
                    startingPriceUnit = cheapest.getPriceUnit();
                }, () -> {
                    startingPrice = null;
                    startingPriceUnit = null;
                });
    }
}
