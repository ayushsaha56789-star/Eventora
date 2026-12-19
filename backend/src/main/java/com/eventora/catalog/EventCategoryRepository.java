package com.eventora.catalog;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EventCategoryRepository extends JpaRepository<EventCategory, Long> {

    List<EventCategory> findAllByActiveTrueOrderBySortOrderAsc();

    List<EventCategory> findAllByGroupAndActiveTrueOrderBySortOrderAsc(EventGroup group);

    List<EventCategory> findAllByTrendingTrueAndActiveTrueOrderBySortOrderAsc();

    Optional<EventCategory> findByCodeAndActiveTrue(String code);

    long countByActiveTrue();
}
