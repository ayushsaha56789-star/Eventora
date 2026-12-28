package com.eventora.checklist;

import com.eventora.catalog.VendorCategory;
import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One item on an event's planning checklist, such as "Book a photographer". A task about a vendor
 * service keeps the service type, so the page can link to matching vendors.
 */
@Getter
@Setter
@Entity
@Table(name = "tasks")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ChecklistTask extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false, updatable = false)
    private Event event;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(length = 500)
    private String note;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TaskPriority priority = TaskPriority.MEDIUM;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vendor_category_id")
    private VendorCategory vendorCategory;

    @Column(nullable = false)
    private boolean done;

    @Column(name = "done_at")
    private Instant doneAt;

    /** True for tasks added from the suggested checklist. */
    @Column(nullable = false, updatable = false)
    private boolean suggested;

    @Version
    @Column(nullable = false)
    private long version;

    public ChecklistTask(Event event, String title, boolean suggested) {
        this.event = event;
        this.title = title;
        this.suggested = suggested;
    }

    /** Marks the task done or not done; the database checks that {@code doneAt} matches. */
    public void markDone(boolean done, Instant now) {
        if (done && !this.done) {
            this.doneAt = now;
        } else if (!done) {
            this.doneAt = null;
        }
        this.done = done;
    }
}
