package com.eventora.vendor;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ServicePackageRepository extends JpaRepository<ServicePackage, Long> {

    /** Active packages from vendors with the given status and an active account, cheapest first. */
    @Query("""
            select p from ServicePackage p
              join fetch p.service s
              join fetch s.vendorProfile v
              join fetch v.primaryCategory
            where p.active = true and s.active = true
              and v.verificationStatus = :status and v.user.status = com.eventora.user.UserStatus.ACTIVE
              and p.priceUnit = :unit
            order by p.price asc, p.id asc
            """)
    List<ServicePackage> findCheapest(VerificationStatus status, PriceUnit unit, Limit limit);

    /**
     * The given packages, if active, in an active service, from a vendor with the given status and
     * an active account.
     */
    @Query("""
            select p from ServicePackage p
              join fetch p.service s
              join fetch s.vendorCategory
              join fetch s.vendorProfile v
              join fetch v.primaryCategory
            where p.id in :ids and p.active = true and s.active = true and v.verificationStatus = :status
              and v.user.status = com.eventora.user.UserStatus.ACTIVE
            """)
    List<ServicePackage> findActiveByIds(Collection<Long> ids, VerificationStatus status);

    @Query("""
            select count(p) from ServicePackage p
            where p.active = true and p.service.active = true
              and p.service.vendorProfile.verificationStatus = :status
              and p.service.vendorProfile.user.status = com.eventora.user.UserStatus.ACTIVE
            """)
    long countActive(VerificationStatus status);

    @Query("select count(p) from ServicePackage p where p.service.vendorProfile.id = :vendorProfileId")
    long countByVendorProfileId(Long vendorProfileId);

    // ---- The vendor's own packages (studio) ----

    @Query("""
            select p from ServicePackage p join fetch p.service s
            where p.id = :id and s.vendorProfile.id = :vendorProfileId
            """)
    Optional<ServicePackage> findMine(Long id, Long vendorProfileId);

    /** All the vendor's packages, active and paused, cheapest first. */
    @Query("""
            select p from ServicePackage p
            where p.service.vendorProfile.id = :vendorProfileId
            order by p.price asc, p.id asc
            """)
    List<ServicePackage> findAllMine(Long vendorProfileId);

    @Query("select p from ServicePackage p where p.service.id = :serviceId order by p.price asc, p.id asc")
    List<ServicePackage> findByService(Long serviceId);

    long countByServiceId(Long serviceId);

    /** The vendor's cheapest active package in an active service: its "starting from" price. */
    @Query("""
            select p from ServicePackage p
            where p.service.vendorProfile.id = :vendorProfileId and p.active = true and p.service.active = true
            order by p.price asc, p.id asc
            """)
    List<ServicePackage> findCheapestOfVendor(Long vendorProfileId, Limit limit);

    /** Bookings that name the package. They keep its name and price, but the link stops it being deleted. */
    @Query("select count(b) from Booking b where b.servicePackage.id = :packageId")
    long countBookings(Long packageId);

    @Query("select count(b) from Booking b where b.servicePackage.service.id = :serviceId")
    long countBookingsOfService(Long serviceId);
}
