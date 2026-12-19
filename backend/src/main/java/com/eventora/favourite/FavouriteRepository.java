package com.eventora.favourite;

import com.eventora.vendor.VerificationStatus;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface FavouriteRepository extends JpaRepository<Favourite, Long> {

    /** The user's favourites whose vendor has the given status, newest first. */
    @Query("""
            select f from Favourite f
              join fetch f.vendorProfile v
              join fetch v.primaryCategory
            where f.userId = :userId and v.verificationStatus = :status
            order by f.createdAt desc, f.id desc
            """)
    List<Favourite> findByUserWithVendorStatus(Long userId, VerificationStatus status);

    long countByUserId(Long userId);

    boolean existsByUserIdAndVendorProfileId(Long userId, Long vendorProfileId);

    /** Adds the favourite unless it exists. Safe when two requests race. Returns the rows inserted (0 or 1). */
    @Modifying
    @Query(value = """
            INSERT INTO favourites (user_id, vendor_profile_id) VALUES (:userId, :vendorProfileId)
            ON CONFLICT (user_id, vendor_profile_id) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(Long userId, Long vendorProfileId);

    @Modifying
    @Query("delete from Favourite f where f.userId = :userId and f.vendorProfile.id = :vendorProfileId")
    int deleteByUserAndVendor(Long userId, Long vendorProfileId);
}
