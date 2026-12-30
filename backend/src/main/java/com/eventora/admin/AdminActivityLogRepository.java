package com.eventora.admin;

import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

interface AdminActivityLogRepository extends JpaRepository<AdminActivityLog, Long>,
        JpaSpecificationExecutor<AdminActivityLog> {

    @Override
    @EntityGraph(attributePaths = "admin")
    Page<AdminActivityLog> findAll(Specification<AdminActivityLog> spec, Pageable pageable);

    @EntityGraph(attributePaths = "admin")
    List<AdminActivityLog> findTop50ByTargetTypeAndTargetIdAndActionInOrderByCreatedAtDescIdDesc(
            ActivityTarget targetType, Long targetId, Collection<ActivityAction> actions);
}
