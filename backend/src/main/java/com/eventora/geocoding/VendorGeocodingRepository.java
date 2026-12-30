package com.eventora.geocoding;

import com.eventora.vendor.VendorProfile;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * The vendor addresses seen as the geocoding queue. Each write is a short transaction of its own and
 * only lands if the address is still the one that was looked up, so a profile saved meanwhile wins.
 *
 * <p>The SQL hash must stay equal to {@link com.eventora.vendor.LocationQuery#hash}: SHA-256 (hex) of
 * the address, a line break and the city, as stored.
 */
public interface VendorGeocodingRepository extends Repository<VendorProfile, Long> {

    /** An address to look up, as stored. */
    interface Address {
        Long getId();

        String getAddress();

        String getCity();

        String getHash();
    }

    /**
     * Approved, non-demo vendors with an active account whose address was never looked up, or
     * changed since, oldest change
     * first. {@code excluded} must not be empty (pass a -1 when there is nothing to leave out).
     */
    @Query(nativeQuery = true, value = """
            select v.id from vendor_profiles v
            where v.verification_status = 'APPROVED' and v.is_demo = false
              and exists (select 1 from users u where u.id = v.user_id and u.status = 'ACTIVE')
              and v.address is not null and btrim(v.address) <> ''
              and v.geocode_query_hash is distinct from
                  encode(sha256(convert_to(v.address || chr(10) || v.city, 'UTF8')), 'hex')
              and v.id not in (:excluded)
            order by v.updated_at, v.id
            limit :limit
            """)
    List<Long> findStale(Collection<Long> excluded, int limit);

    @Query("""
            select v.id as id, v.address as address, v.city as city, v.geocodeQueryHash as hash
            from VendorProfile v where v.id = :id
            """)
    Optional<Address> findAddress(Long id);

    /** Records the place found for this address. 0 when the address changed meanwhile. */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(nativeQuery = true, value = """
            update vendor_profiles
            set latitude = :latitude, longitude = :longitude, geocode_query_hash = :hash, geocoded_at = :at
            where id = :id and address = :address and city = :city
            """)
    int saveFound(Long id, String address, String city, BigDecimal latitude, BigDecimal longitude,
                  String hash, Instant at);

    /** Records that nothing was found for this address, so it is not asked again until it changes. */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(nativeQuery = true, value = """
            update vendor_profiles
            set latitude = null, longitude = null, geocode_query_hash = :hash, geocoded_at = :at
            where id = :id and address = :address and city = :city
            """)
    int saveNotFound(Long id, String address, String city, String hash, Instant at);

    /** Forgets the location of vendors who took their address away, so the old point is not kept. */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(nativeQuery = true, value = """
            update vendor_profiles
            set latitude = null, longitude = null, geocode_query_hash = null, geocoded_at = null
            where geocode_query_hash is not null and (address is null or btrim(address) = '')
            """)
    int clearRemoved();
}
