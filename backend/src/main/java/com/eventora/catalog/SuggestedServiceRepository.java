package com.eventora.catalog;

import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SuggestedServiceRepository extends JpaRepository<SuggestedService, Long> {

    @EntityGraph(attributePaths = "vendorCategory")
    List<SuggestedService> findAllByEventCategoryIdOrderBySortOrderAsc(Long eventCategoryId);
}
