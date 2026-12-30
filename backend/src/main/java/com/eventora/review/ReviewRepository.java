package com.eventora.review;

import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ReviewRepository extends JpaRepository<Review, Long> {

    boolean existsByBookingId(Long bookingId);

    /** A vendor's reviews that are shown (not HIDDEN), newest first, with what the card needs. */
    @Query(value = """
            select r from Review r
            join fetch r.booking b join fetch b.customer join fetch b.event e join fetch e.eventCategory
            where r.vendorProfileId = :vendorProfileId and r.status <> com.eventora.review.ReviewStatus.HIDDEN
            order by r.createdAt desc, r.id desc
            """,
            countQuery = """
            select count(r) from Review r
            where r.vendorProfileId = :vendorProfileId and r.status <> com.eventora.review.ReviewStatus.HIDDEN
            """)
    Page<Review> findShown(Long vendorProfileId, Pageable pageable);

    /** How many shown reviews the vendor has at each star rating. Ratings with none are left out. */
    @Query("""
            select r.rating as stars, count(r) as count from Review r
            where r.vendorProfileId = :vendorProfileId and r.status <> com.eventora.review.ReviewStatus.HIDDEN
            group by r.rating
            """)
    List<StarCount> countByStars(Long vendorProfileId);

    /** One of the vendor's reviews, with what the card needs. */
    @Query("""
            select r from Review r
            join fetch r.booking b join fetch b.customer join fetch b.event e join fetch e.eventCategory
            where r.id = :id and r.vendorProfileId = :vendorProfileId
            """)
    Optional<Review> findMine(Long id, Long vendorProfileId);

    interface StarCount {
        Integer getStars();

        Long getCount();
    }
}
