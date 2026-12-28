package com.eventora.budget;

import com.eventora.common.persistence.BaseEntity;
import com.eventora.event.Event;
import com.eventora.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A cost that is not a booking on Eventora, for example return gifts or a vendor booked elsewhere. */
@Getter
@Setter
@Entity
@Table(name = "expenses")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Expense extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false, updatable = false)
    private Event event;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "budget_category_id")
    private BudgetCategory category;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(name = "paid_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal paidAmount = BigDecimal.ZERO;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Column(length = 500)
    private String note;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by_id", updatable = false)
    private User createdBy;

    /**
     * The member who paid, and their name when it was recorded. Not a link to the member row: the
     * record stays when that person later leaves the event.
     */
    @Column(name = "paid_by_member_id")
    private Long paidByMemberId;

    @Column(name = "paid_by_name", length = 120)
    private String paidByName;

    @Version
    @Column(nullable = false)
    private long version;

    public Expense(Event event, User createdBy) {
        this.event = event;
        this.createdBy = createdBy;
    }
}
