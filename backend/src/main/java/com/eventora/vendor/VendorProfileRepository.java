package com.eventora.vendor;

import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface VendorProfileRepository extends JpaRepository<VendorProfile, Long>, JpaSpecificationExecutor<VendorProfile> {

    Optional<VendorProfile> findByUserId(Long userId);

    boolean existsBySlug(String slug);

    @EntityGraph(attributePaths = "primaryCategory")
    Optional<VendorProfile> findBySlug(String slug);

    long countByVerificationStatus(VerificationStatus status);

    @EntityGraph(attributePaths = "primaryCategory")
    List<VendorProfile> findTop8ByVerificationStatusAndFeaturedTrueOrderByBusinessNameAsc(VerificationStatus status);

    /** Distinct cities served by vendors with the given status (base cities are also service areas). */
    @Query("select count(distinct lower(a.city)) from VendorServiceArea a where a.vendorProfile.verificationStatus = :status")
    long countServedCities(VerificationStatus status);

    /**
     * Locks the vendor row until the transaction ends. Confirming a booking takes this lock first, so
     * two confirmations for the same vendor run one after the other and the second sees the first.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select v from VendorProfile v where v.id = :id")
    Optional<VendorProfile> lockById(Long id);

    @Override
    @EntityGraph(attributePaths = "primaryCategory")
    Page<VendorProfile> findAll(Specification<VendorProfile> spec, Pageable pageable);

    @Query("select v.id from VendorProfile v where v.user.id = :userId")
    Optional<Long> findIdByUserId(Long userId);

    // Figures worked out from other tables (photos, packages, reviews). These bulk updates leave
    // the profile's version alone, so a vendor editing the profile form at the same time doesn't
    // get a false "someone else changed this" when saving.

    @Modifying
    @Query("update VendorProfile v set v.coverImageUrl = :url where v.id = :id")
    void updateCoverImageUrl(Long id, String url);

    @Modifying
    @Query("update VendorProfile v set v.startingPrice = :price, v.startingPriceUnit = :unit where v.id = :id")
    void updateStartingPrice(Long id, BigDecimal price, PriceUnit unit);

    @Modifying
    @Query("update VendorProfile v set v.ratingAvg = :average, v.reviewCount = :count where v.id = :id")
    void updateRating(Long id, BigDecimal average, int count);
}
