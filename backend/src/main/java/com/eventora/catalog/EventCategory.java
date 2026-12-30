package com.eventora.catalog;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** An event type such as Birthday or Sangeet. Seeded by Flyway (V2); admins add and edit them. */
@Getter
@Entity
@Table(name = "event_categories")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class EventCategory extends BaseEntity {

    @Column(nullable = false, length = 40, unique = true)
    private String code;

    @Enumerated(EnumType.STRING)
    @Column(name = "group_code", nullable = false, length = 20)
    private EventGroup group;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(length = 300)
    private String description;

    /** Lucide icon name, for example {@code cake}. */
    @Column(length = 40)
    private String icon;

    @Column(name = "image_url", length = 300)
    private String imageUrl;

    @Column(nullable = false)
    private boolean trending;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(nullable = false)
    private boolean active;

    @OneToMany(mappedBy = "eventCategory")
    @OrderBy("sortOrder ASC")
    private List<SuggestedService> suggestedServices = new ArrayList<>();

    /** A category an admin adds. */
    public EventCategory(String code, EventGroup group, String name, String description, String icon,
                         boolean trending, int sortOrder, boolean active) {
        this.code = code;
        update(group, name, description, icon, trending, sortOrder, active);
    }

    /** An admin's edit. The code never changes: links and saved searches use it. */
    public void update(EventGroup group, String name, String description, String icon, boolean trending,
                       int sortOrder, boolean active) {
        this.group = group;
        this.name = name;
        this.description = description;
        this.icon = icon;
        this.trending = trending;
        this.sortOrder = sortOrder;
        this.active = active;
    }
}
