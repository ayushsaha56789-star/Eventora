package com.eventora.vendor;

import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ServicePackageRepository extends JpaRepository<ServicePackage, Long> {

    /** Active packages from vendors with the given status, cheapest first. */
    @Query("""
            select p from ServicePackage p
              join fetch p.service s
              join fetch s.vendorProfile v
              join fetch v.primaryCategory
            where p.active = true and s.active = true
              and v.verificationStatus = :status and p.priceUnit = :unit
            order by p.price asc, p.id asc
            """)
    List<ServicePackage> findCheapest(VerificationStatus status, PriceUnit unit, Limit limit);

    /** The given packages, if active, in an active service, from a vendor with the given status. */
    @Query("""
            select p from ServicePackage p
              join fetch p.service s
              join fetch s.vendorCategory
              join fetch s.vendorProfile v
              join fetch v.primaryCategory
            where p.id in :ids and p.active = true and s.active = true and v.verificationStatus = :status
            """)
    List<ServicePackage> findActiveByIds(Collection<Long> ids, VerificationStatus status);

    @Query("""
            select count(p) from ServicePackage p
            where p.active = true and p.service.active = true
              and p.service.vendorProfile.verificationStatus = :status
            """)
    long countActive(VerificationStatus status);

    @Query("select count(p) from ServicePackage p where p.service.vendorProfile.id = :vendorProfileId")
    long countByVendorProfileId(Long vendorProfileId);
}
