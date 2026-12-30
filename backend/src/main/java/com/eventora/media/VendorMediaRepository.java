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

    /**
     * Bytes taken by the photos of vendors still waiting for approval. Rejected and suspended
     * vendors can't add photos, so theirs don't count: one suspended vendor's full gallery can't
     * fill the pool for everyone new.
     */
    @Query("""
            select coalesce(sum(m.sizeBytes), 0) from VendorMedia m
            where m.vendorProfileId in (
                select v.id from VendorProfile v
                where v.verificationStatus = com.eventora.vendor.VerificationStatus.PENDING)
            """)
    long waitingBytes();
}
