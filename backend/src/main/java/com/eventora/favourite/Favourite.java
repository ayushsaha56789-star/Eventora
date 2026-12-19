package com.eventora.favourite;

import com.eventora.vendor.VendorProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.Immutable;

/**
 * A vendor a customer saved (table {@code favourites}). Rows are written with an idempotent
 * {@code INSERT ... ON CONFLICT DO NOTHING} in {@link FavouriteRepository}, so this entity is read-only.
 */
@Getter
@Entity
@Immutable
@Table(name = "favourites")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Favourite {

    @Id
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_profile_id", nullable = false)
    private VendorProfile vendorProfile;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
}
