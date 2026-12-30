package com.eventora.catalog;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** A service category such as Caterers or Photographers. Seeded by Flyway (V2); admins add and edit them. */
@Getter
@Entity
@Table(name = "vendor_categories")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VendorCategory extends BaseEntity {

    @Column(nullable = false, length = 40, unique = true)
    private String code;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(length = 300)
    private String description;

    /** Lucide icon name, for example {@code camera}. */
    @Column(length = 40)
    private String icon;

    @Column(name = "image_url", length = 300)
    private String imageUrl;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(nullable = false)
    private boolean active;

    /** A category an admin adds. */
    public VendorCategory(String code, String name, String description, String icon, int sortOrder, boolean active) {
        this.code = code;
        update(name, description, icon, sortOrder, active);
    }

    /** An admin's edit. The code never changes: links and saved searches use it. */
    public void update(String name, String description, String icon, int sortOrder, boolean active) {
        this.name = name;
        this.description = description;
        this.icon = icon;
        this.sortOrder = sortOrder;
        this.active = active;
    }
}
