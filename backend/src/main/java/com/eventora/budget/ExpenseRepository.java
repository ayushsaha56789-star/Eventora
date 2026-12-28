package com.eventora.budget;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseRepository extends JpaRepository<Expense, Long> {

    /** Newest first. */
    @EntityGraph(attributePaths = "category")
    List<Expense> findByEventIdOrderByCreatedAtDescIdDesc(Long eventId);

    @EntityGraph(attributePaths = "category")
    Optional<Expense> findByIdAndEventId(Long id, Long eventId);

    long countByEventId(Long eventId);
}
