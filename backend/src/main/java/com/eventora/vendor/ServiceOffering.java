package com.eventora.vendor;

import com.eventora.catalog.VendorCategory;
import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A service a vendor offers, for example "Wedding photography" (table {@code services}).
 * Named ServiceOffering to avoid confusion with Spring's {@code @Service}.
 */
@Getter
@Setter
@Entity
@Table(name = "services")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ServiceOffering extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_profile_id", nullable = false)
    private VendorProfile vendorProfile;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_category_id", nullable = false)
    private VendorCategory vendorCategory;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(columnDefinition = "text")
    private String description;

    @Column(nullable = false)
    private boolean active = true;

    @OneToMany(mappedBy = "service", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("price ASC")
    private List<ServicePackage> packages = new ArrayList<>();

    ServiceOffering(VendorProfile vendorProfile, VendorCategory vendorCategory, String title, String description) {
        this.vendorProfile = vendorProfile;
        this.vendorCategory = vendorCategory;
        this.title = title;
        this.description = description;
    }

    public ServicePackage addPackage(ServicePackage servicePackage) {
        servicePackage.setService(this);
        packages.add(servicePackage);
        return servicePackage;
    }
}
