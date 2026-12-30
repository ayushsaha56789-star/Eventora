package com.eventora.setting;

import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** The stored value of one {@link PlatformSettingKey}. */
@Getter
@Entity
@Table(name = "platform_settings")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PlatformSetting {

    @Id
    @Column(name = "setting_key", length = 60)
    private String key;

    @Column(nullable = false, length = 500)
    private String value;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by_id")
    private User updatedBy;

    /** Null until saved, so Spring Data inserts a row for a key that has none yet. */
    @Version
    private Long version;

    PlatformSetting(String key, String value) {
        this.key = key;
        this.value = value;
    }

    void change(String newValue, User by, Instant at) {
        this.value = newValue;
        this.updatedBy = by;
        this.updatedAt = at;
    }
}
