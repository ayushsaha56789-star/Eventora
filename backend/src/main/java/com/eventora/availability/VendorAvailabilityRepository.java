package com.eventora.availability;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VendorAvailabilityRepository extends JpaRepository<VendorAvailability, Long> {

    boolean existsByVendorProfileIdAndDay(Long vendorProfileId, LocalDate day);

    Optional<VendorAvailability> findByVendorProfileIdAndDay(Long vendorProfileId, LocalDate day);

    List<VendorAvailability> findByVendorProfileIdAndDayBetweenOrderByDayAsc(Long vendorProfileId, LocalDate from,
                                                                             LocalDate to);
}
