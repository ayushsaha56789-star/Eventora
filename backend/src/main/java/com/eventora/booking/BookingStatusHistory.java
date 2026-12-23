package com.eventora.booking;

import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.Immutable;

/** One row per status change, written in the same transaction as the change. Never updated. */
@Getter
@Entity
@Immutable
@Table(name = "booking_status_history")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class BookingStatusHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Enumerated(EnumType.STRING)
    @Column(name = "from_status", length = 20)
    private BookingStatus fromStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "to_status", nullable = false, length = 20)
    private BookingStatus toStatus;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "changed_by")
    private User changedBy;

    /** What a person wrote: a reason for declining, rejecting or cancelling. */
    @Column(length = 500)
    private String note;

    /** A note the server wrote itself, shown in the reader's language; null for most changes. */
    @Enumerated(EnumType.STRING)
    @Column(name = "note_code", length = 40)
    private HistoryNote noteCode;

    /** The quotation's version, set with {@code noteCode}. */
    @Column(name = "quotation_version")
    private Integer quotationVersion;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public BookingStatusHistory(Booking booking, BookingStatus fromStatus, BookingStatus toStatus, User changedBy,
                                String note) {
        this.booking = booking;
        this.fromStatus = fromStatus;
        this.toStatus = toStatus;
        this.changedBy = changedBy;
        this.note = note;
    }

    public BookingStatusHistory(Booking booking, BookingStatus fromStatus, BookingStatus toStatus, User changedBy,
                                String note, HistoryNote noteCode, Integer quotationVersion) {
        this(booking, fromStatus, toStatus, changedBy, note);
        this.noteCode = noteCode;
        this.quotationVersion = quotationVersion;
    }

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }
}
