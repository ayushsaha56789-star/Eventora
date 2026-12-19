package com.eventora.catalog;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VendorCategoryRepository extends JpaRepository<VendorCategory, Long> {

    List<VendorCategory> findAllByActiveTrueOrderBySortOrderAsc();

    Optional<VendorCategory> findByCodeAndActiveTrue(String code);

    Optional<VendorCategory> findByCode(String code);

    long countByActiveTrue();
}
