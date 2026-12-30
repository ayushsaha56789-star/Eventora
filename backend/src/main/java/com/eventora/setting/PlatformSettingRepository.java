package com.eventora.setting;

import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PlatformSettingRepository extends JpaRepository<PlatformSetting, String> {

    @EntityGraph(attributePaths = "updatedBy")
    List<PlatformSetting> findAllByKeyIn(List<String> keys);
}
