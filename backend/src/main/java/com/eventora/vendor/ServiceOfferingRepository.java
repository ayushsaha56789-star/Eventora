package com.eventora.vendor;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** The vendor's own services, for the studio. Public pages read services through the vendor profile. */
public interface ServiceOfferingRepository extends JpaRepository<ServiceOffering, Long> {

    /** All the vendor's services, active and paused, oldest first. */
    @Query("""
            select s from ServiceOffering s join fetch s.vendorCategory
            where s.vendorProfile.id = :vendorProfileId
            order by s.id asc
            """)
    List<ServiceOffering> findMine(Long vendorProfileId);

    @Query("""
            select s from ServiceOffering s join fetch s.vendorCategory
            where s.id = :id and s.vendorProfile.id = :vendorProfileId
            """)
    Optional<ServiceOffering> findMine(Long id, Long vendorProfileId);

    long countByVendorProfileId(Long vendorProfileId);

    /** The categories the vendor's services are listed under. */
    @Query("select distinct s.vendorCategory.id from ServiceOffering s where s.vendorProfile.id = :vendorProfileId")
    List<Long> findCategoryIdsInUse(Long vendorProfileId);
}
