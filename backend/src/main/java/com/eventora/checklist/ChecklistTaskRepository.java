package com.eventora.checklist;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChecklistTaskRepository extends JpaRepository<ChecklistTask, Long> {

    @EntityGraph(attributePaths = "vendorCategory")
    List<ChecklistTask> findByEventId(Long eventId);

    Optional<ChecklistTask> findByIdAndEventId(Long id, Long eventId);

    long countByEventId(Long eventId);
}
