package com.eventora.budget;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BudgetCategoryRepository extends JpaRepository<BudgetCategory, Long> {

    @EntityGraph(attributePaths = "vendorCategory")
    List<BudgetCategory> findByEventIdOrderBySortOrderAscIdAsc(Long eventId);

    Optional<BudgetCategory> findByIdAndEventId(Long id, Long eventId);
}
