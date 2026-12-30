package com.eventora.media;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface VendorMediaRepository extends JpaRepository<VendorMedia, Long> {

    /** The gallery: the cover first, then newest first. */
    @Query("""
            select m from VendorMedia m where m.vendorProfileId = :vendorProfileId
            order by m.cover desc, m.createdAt desc, m.id desc
            """)
    List<VendorMedia> findGallery(Long vendorProfileId);

    Optional<VendorMedia> findByIdAndVendorProfileId(Long id, Long vendorProfileId);

    long countByVendorProfileId(Long vendorProfileId);

    /** Bytes taken by every vendor's photos together. */
    @Query("select coalesce(sum(m.sizeBytes), 0) from VendorMedia m")
    long totalBytes();
}
