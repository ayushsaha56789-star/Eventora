package com.eventora.favourite;

import com.eventora.vendor.VerificationStatus;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface FavouriteRepository extends JpaRepository<Favourite, Long> {

    /**
     * First key of the user lock below, so it never meets another feature's advisory lock.
     * In use: 7001 in EventRepository, 7002 here.
     */
    int USER_LOCK_SPACE = 7002;

    /** The user's favourites whose vendor has the given status and an active account, newest first. */
    @Query("""
            select f from Favourite f
              join fetch f.vendorProfile v
              join fetch v.primaryCategory
            where f.userId = :userId and v.verificationStatus = :status and v.user.status = com.eventora.user.UserStatus.ACTIVE
            order by f.createdAt desc, f.id desc
            """)
    List<Favourite> findByUserWithVendorStatus(Long userId, VerificationStatus status);

    long countByUserId(Long userId);

    /**
     * Waits until no other transaction holds this user's favourites lock, then holds it until this
     * transaction ends. Taken before counting against {@link FavouriteService#MAX_FAVOURITES}, so
     * parallel requests from one account count one after the other. Ids above 2^31 share a key
     * with a smaller one, which only means they wait for each other. Always returns 1.
     */
    @Query(value = "SELECT 1 FROM pg_advisory_xact_lock(" + USER_LOCK_SPACE
            + ", cast(mod(:userId, 2147483647) as integer))", nativeQuery = true)
    int lockUser(Long userId);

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
