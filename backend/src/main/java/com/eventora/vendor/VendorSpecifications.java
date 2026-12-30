package com.eventora.vendor;

import com.eventora.catalog.SuggestedService;
import com.eventora.catalog.VendorCategory;
import com.eventora.user.UserStatus;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.data.jpa.domain.Specification;

/**
 * Composable search filters for {@link VendorProfile}. Only listed vendors are ever returned:
 * APPROVED, with an account that is not suspended.
 */
final class VendorSpecifications {

    private VendorSpecifications() {}

    static Specification<VendorProfile> forSearch(VendorSearchCriteria criteria) {
        List<Specification<VendorProfile>> specs = new ArrayList<>();
        specs.add(listed());
        if (criteria.category() != null) {
            specs.add(offersCategory(criteria.category()));
        }
        if (criteria.eventType() != null) {
            specs.add(suitsEventType(criteria.eventType()));
        }
        if (criteria.city() != null) {
            specs.add(servesCity(criteria.city()));
        }
        if (criteria.q() != null) {
            specs.add(matchesText(criteria.q()));
        }
        if (criteria.filtersPackages()) {
            specs.add(hasMatchingPackage(criteria.minPrice(), criteria.maxPrice(), criteria.guests()));
        }
        if (criteria.minRating() != null) {
            specs.add(ratedAtLeast(criteria.minRating()));
        }
        return Specification.allOf(specs);
    }

    static Specification<VendorProfile> listed() {
        return (root, query, cb) -> cb.and(
                cb.equal(root.get("verificationStatus"), VerificationStatus.APPROVED),
                cb.equal(root.get("user").get("status"), UserStatus.ACTIVE));
    }

    /** The vendor offers this vendor category (primary or secondary). */
    static Specification<VendorProfile> offersCategory(String categoryCode) {
        return (root, query, cb) -> {
            Subquery<Long> sub = query.subquery(Long.class);
            Root<VendorProfile> vendor = sub.from(VendorProfile.class);
            Join<VendorProfile, VendorCategory> category = vendor.join("categories");
            sub.select(vendor.get("id")).where(
                    cb.equal(vendor.get("id"), root.get("id")),
                    cb.equal(category.get("code"), categoryCode));
            return cb.exists(sub);
        };
    }

    /** The vendor offers at least one category suggested for this event type. */
    static Specification<VendorProfile> suitsEventType(String eventCode) {
        return (root, query, cb) -> {
            Subquery<Long> sub = query.subquery(Long.class);
            Root<VendorProfile> vendor = sub.from(VendorProfile.class);
            Join<VendorProfile, VendorCategory> category = vendor.join("categories");
            Root<SuggestedService> suggestion = sub.from(SuggestedService.class);
            sub.select(vendor.get("id")).where(
                    cb.equal(vendor.get("id"), root.get("id")),
                    cb.equal(suggestion.get("vendorCategory"), category),
                    cb.equal(suggestion.get("eventCategory").get("code"), eventCode));
            return cb.exists(sub);
        };
    }

    /** Base city or any service area matches, ignoring case. */
    static Specification<VendorProfile> servesCity(String city) {
        String normalised = city.toLowerCase(Locale.ROOT);
        return (root, query, cb) -> {
            Subquery<Long> sub = query.subquery(Long.class);
            Root<VendorServiceArea> area = sub.from(VendorServiceArea.class);
            sub.select(area.get("id")).where(
                    cb.equal(area.get("vendorProfile"), root),
                    cb.equal(cb.lower(area.get("city")), normalised));
            return cb.or(cb.equal(cb.lower(root.get("city")), normalised), cb.exists(sub));
        };
    }

    /** Free-text match on business name, tagline or primary category name. */
    static Specification<VendorProfile> matchesText(String text) {
        String pattern = "%" + escapeLike(text.toLowerCase(Locale.ROOT)) + "%";
        return (root, query, cb) -> cb.or(
                cb.like(cb.lower(root.get("businessName")), pattern, '\\'),
                cb.like(cb.lower(root.get("tagline")), pattern, '\\'),
                cb.like(cb.lower(root.get("primaryCategory").get("name")), pattern, '\\'));
    }

    /**
     * The vendor has one active package (in an active service) that fits the price range and the
     * guest count together. With a guest count, a per-guest price is compared as price × guests.
     */
    static Specification<VendorProfile> hasMatchingPackage(BigDecimal minPrice, BigDecimal maxPrice, Integer guests) {
        return (root, query, cb) -> {
            Subquery<Long> sub = query.subquery(Long.class);
            Root<ServicePackage> pkg = sub.from(ServicePackage.class);
            Join<ServicePackage, ServiceOffering> service = pkg.join("service");
            List<Predicate> where = new ArrayList<>();
            where.add(cb.equal(service.get("vendorProfile"), root));
            where.add(cb.isTrue(pkg.get("active")));
            where.add(cb.isTrue(service.get("active")));

            Expression<BigDecimal> price = pkg.get("price");
            if (guests != null) {
                price = cb.<BigDecimal>selectCase()
                        .when(cb.equal(pkg.get("priceUnit"), PriceUnit.PER_GUEST),
                                cb.prod(pkg.<BigDecimal>get("price"), BigDecimal.valueOf(guests)))
                        .otherwise(pkg.<BigDecimal>get("price"));
                Expression<Integer> min = pkg.get("minGuests");
                Expression<Integer> max = pkg.get("maxGuests");
                where.add(cb.or(cb.isNull(min), cb.le(min, guests)));
                where.add(cb.or(cb.isNull(max), cb.ge(max, guests)));
            }
            if (minPrice != null) {
                where.add(cb.ge(price, minPrice));
            }
            if (maxPrice != null) {
                where.add(cb.le(price, maxPrice));
            }
            sub.select(pkg.get("id")).where(where.toArray(Predicate[]::new));
            return cb.exists(sub);
        };
    }

    /** Average rating of published reviews is at least this. Vendors without reviews never match. */
    static Specification<VendorProfile> ratedAtLeast(BigDecimal minRating) {
        return (root, query, cb) -> cb.greaterThanOrEqualTo(root.get("ratingAvg"), minRating);
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
