import { Booking, PaymentKind, PaymentRecord, PaymentRecordStatus } from '../../core/api/api.models';
import { testCategory } from '../../../testing/fixtures';
import { recordableAmount, suggestedPayment } from './payment-form';

function booking(changes: Partial<Booking> = {}): Booking {
  return {
    id: 3,
    bookingRef: 'EVT-ABC123',
    status: 'CONFIRMED',
    paymentStatus: 'PENDING',
    event: {
      id: 9,
      title: 'Asha’s sangeet',
      eventType: 'sangeet',
      eventTypeName: 'Sangeet',
      customCategoryName: null,
      eventDate: '2027-02-14',
      city: 'Delhi',
      guestCount: 150,
    },
    vendor: {
      slug: 'beat-bazaar',
      businessName: 'Beat Bazaar DJs',
      city: 'Delhi',
      coverImageUrl: null,
      primaryCategory: testCategory('djs'),
      demo: true,
    },
    customer: { name: 'Asha Verma' },
    servicePackage: { id: 12, name: 'Sangeet Starter', price: 50_000, priceUnit: 'FIXED' },
    startAt: '2027-02-14T11:30:00Z',
    endAt: '2027-02-14T17:30:00Z',
    allDay: false,
    date: '2027-02-14',
    startTime: '17:00:00',
    endTime: '23:00:00',
    guestCount: 150,
    estimatedAmount: 50_000,
    agreedAmount: 50_000,
    advanceAmount: 10_000,
    amountPaid: 0,
    amountRefunded: 0,
    balanceDue: 50_000,
    customerNote: null,
    rejectionReason: null,
    cancelledBy: null,
    cancelReason: null,
    confirmedAt: '2026-12-20T10:00:00Z',
    completedAt: null,
    cancelledAt: null,
    unreadMessages: 0,
    actions: ['RECORD_PAYMENT'],
    demo: true,
    createdAt: '2026-12-18T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...changes,
  };
}

let nextId = 1;
function payment(amount: number, kind: PaymentKind, status: PaymentRecordStatus): PaymentRecord {
  return {
    id: nextId++,
    amount,
    kind,
    method: 'UPI',
    status,
    reference: null,
    note: null,
    paidAt: null,
    refundOfId: null,
    refundable: 0,
    recordedBy: 'CUSTOMER',
    demo: true,
    createdAt: '2026-12-20T10:00:00Z',
  };
}

describe('recordableAmount', () => {
  it('is the whole agreed amount before any payment', () => {
    expect(recordableAmount(booking(), [])).toBe(50_000);
  });

  it('is zero until an amount is agreed', () => {
    expect(recordableAmount(booking({ agreedAmount: null }), [])).toBe(0);
    expect(recordableAmount(booking({ agreedAmount: null }), [payment(1000, 'ADVANCE', 'CONFIRMED')])).toBe(0);
  });

  it('takes off confirmed payments and those waiting for the vendor, but not failed ones', () => {
    const payments = [
      payment(10_000, 'ADVANCE', 'CONFIRMED'),
      payment(5000, 'INSTALMENT', 'RECORDED'),
      payment(20_000, 'INSTALMENT', 'FAILED'),
    ];
    expect(recordableAmount(booking(), payments)).toBe(35_000);
  });

  it('adds back confirmed refunds only', () => {
    const payments = [
      payment(30_000, 'ADVANCE', 'CONFIRMED'),
      payment(5000, 'REFUND', 'CONFIRMED'),
      payment(2000, 'REFUND', 'RECORDED'),
      payment(1000, 'REFUND', 'FAILED'),
    ];
    expect(recordableAmount(booking(), payments)).toBe(25_000);
  });

  it('works in paise, so decimal amounts add up exactly', () => {
    const payments = [payment(0.1, 'ADVANCE', 'CONFIRMED'), payment(0.2, 'INSTALMENT', 'CONFIRMED')];
    expect(recordableAmount(booking({ agreedAmount: 1000.3 }), payments)).toBe(1000);
    expect(recordableAmount(booking({ agreedAmount: 0.3 }), payments)).toBe(0);
    expect(recordableAmount(booking({ agreedAmount: 13_500.75 }), [payment(3500.25, 'ADVANCE', 'CONFIRMED')])).toBe(
      10_000.5,
    );
  });

  it('never goes below zero', () => {
    const payments = [payment(45_000, 'ADVANCE', 'CONFIRMED'), payment(10_000, 'FINAL', 'RECORDED')];
    expect(recordableAmount(booking(), payments)).toBe(0);
  });
});

describe('suggestedPayment', () => {
  it('suggests the advance first', () => {
    expect(suggestedPayment(booking(), 50_000)).toEqual({ amount: 10_000, kind: 'ADVANCE' });
  });

  it('suggests an advance that exactly fills the room', () => {
    expect(suggestedPayment(booking({ advanceAmount: 50_000 }), 50_000)).toEqual({ amount: 50_000, kind: 'ADVANCE' });
  });

  it('skips the advance when there is none or it no longer fits', () => {
    expect(suggestedPayment(booking({ advanceAmount: null }), 50_000)).toEqual({ amount: 50_000, kind: 'FINAL' });
    expect(suggestedPayment(booking({ advanceAmount: 0 }), 50_000)).toEqual({ amount: 50_000, kind: 'FINAL' });
    expect(suggestedPayment(booking({ advanceAmount: 60_000 }), 50_000)).toEqual({ amount: 50_000, kind: 'FINAL' });
  });

  it('suggests the final payment once something has been paid and the rest settles up', () => {
    const b = booking({ amountPaid: 10_000, balanceDue: 40_000 });
    expect(suggestedPayment(b, 40_000)).toEqual({ amount: 40_000, kind: 'FINAL' });
  });

  it('suggests an instalment when the room is less than the balance due', () => {
    // A 5,000 record is still waiting for the vendor, so only 35,000 can be recorded.
    const b = booking({ amountPaid: 10_000, balanceDue: 40_000 });
    expect(suggestedPayment(b, 35_000)).toEqual({ amount: 35_000, kind: 'INSTALMENT' });
  });

  it('treats the room as final when no balance is known', () => {
    expect(suggestedPayment(booking({ amountPaid: 5000, balanceDue: null }), 45_000)).toEqual({
      amount: 45_000,
      kind: 'FINAL',
    });
  });

  it('suggests nothing when nothing can be recorded', () => {
    expect(suggestedPayment(booking({ amountPaid: 50_000, balanceDue: 0 }), 0)).toEqual({ amount: 0, kind: 'INSTALMENT' });
    expect(suggestedPayment(booking({ agreedAmount: null, balanceDue: null, advanceAmount: null }), 0)).toEqual({
      amount: 0,
      kind: 'INSTALMENT',
    });
  });

  it('does not suggest the advance again while a recorded one waits for the vendor', () => {
    const b = booking({ amountPaid: 0, balanceDue: 50_000 });
    const payments = [payment(10_000, 'ADVANCE', 'RECORDED')];
    expect(suggestedPayment(b, recordableAmount(b, payments))).toEqual({ amount: 40_000, kind: 'INSTALMENT' });
  });

  it('works with the recordable amount', () => {
    const b = booking({ amountPaid: 10_000, balanceDue: 40_000 });
    const payments = [payment(10_000, 'ADVANCE', 'CONFIRMED')];
    expect(suggestedPayment(b, recordableAmount(b, payments))).toEqual({ amount: 40_000, kind: 'FINAL' });
  });
});
