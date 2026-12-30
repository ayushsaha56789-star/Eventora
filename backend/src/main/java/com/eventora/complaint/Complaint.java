package com.eventora.complaint;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** A problem a customer or vendor raised, optionally about one of their own bookings. */
@Getter
@Entity
@Table(name = "complaints")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Complaint extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "raised_by_id", nullable = false, updatable = false)
    private User raisedBy;

    /** Null when it isn't about one booking, or the booking was deleted. */
    @Column(name = "booking_id", updatable = false)
    private Long bookingId;

    @Column(nullable = false, length = 120, updatable = false)
    private String subject;

    @Column(nullable = false, length = 2000, updatable = false)
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ComplaintStatus status = ComplaintStatus.OPEN;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_admin_id")
    private User assignedAdmin;

    @Column(length = 500)
    private String resolution;

    @Version
    @Column(nullable = false)
    private long version;

    Complaint(User raisedBy, Long bookingId, String subject, String description) {
        this.raisedBy = raisedBy;
        this.bookingId = bookingId;
        this.subject = subject;
        this.description = description;
    }

    void take(User admin) {
        status = ComplaintStatus.IN_REVIEW;
        assignedAdmin = admin;
    }

    void resolve(User admin, String note) {
        status = ComplaintStatus.RESOLVED;
        if (assignedAdmin == null) {
            assignedAdmin = admin;
        }
        resolution = note;
    }

    void close(User admin, String note) {
        status = ComplaintStatus.CLOSED;
        if (assignedAdmin == null) {
            assignedAdmin = admin;
        }
        resolution = note;
    }

    void reopen() {
        status = ComplaintStatus.OPEN;
        assignedAdmin = null;
        resolution = null;
    }
}
