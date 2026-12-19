package com.eventora.user;

import com.eventora.common.persistence.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Customer-specific details (1:1 with a CUSTOMER user). */
@Getter
@Setter
@Entity
@Table(name = "customer_profiles")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class CustomerProfile extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(length = 80)
    private String city;

    @Column(name = "avatar_url", length = 500)
    private String avatarUrl;

    public CustomerProfile(User user, String city) {
        this.user = user;
        this.city = city;
    }
}
