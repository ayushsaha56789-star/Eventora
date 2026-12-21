import { Booking, BookingDetail, BookingStatus, Quotation, QuotationStatus } from '../../core/api/api.models';
import { waitingQuotation } from './booking-quotations';

function quotation(versionNo: number, status: QuotationStatus): Quotation {
  return {
    id: 100 + versionNo,
    bookingId: 3,
    versionNo,
    amount: 45_000 + versionNo * 1000,
    advanceAmount: 10_000,
    terms: null,
    validUntil: '2027-01-10',
    status,
    lineItems: [],
    createdAt: '2026-12-20T10:00:00Z',
  };
}

/** Only the parts `waitingQuotation` reads; the rest of the booking doesn't matter here. */
function detail(status: BookingStatus, quotations: Quotation[]): BookingDetail {
  return { booking: { id: 3, status } as Booking, quotations, history: [], payments: [] };
}

describe('waitingQuotation', () => {
  it('is the newest quotation the customer has not answered', () => {
    const d = detail('QUOTATION_SENT', [quotation(3, 'SENT'), quotation(2, 'SUPERSEDED'), quotation(1, 'DECLINED')]);
    expect(waitingQuotation(d)?.versionNo).toBe(3);
  });

  it('includes a quotation that has expired, so the customer can see it ran out', () => {
    const d = detail('QUOTATION_SENT', [quotation(2, 'EXPIRED'), quotation(1, 'SUPERSEDED')]);
    expect(waitingQuotation(d)?.versionNo).toBe(2);
  });

  it('skips answered and withdrawn quotations', () => {
    const d = detail('QUOTATION_SENT', [quotation(3, 'WITHDRAWN'), quotation(2, 'SENT'), quotation(1, 'DECLINED')]);
    expect(waitingQuotation(d)?.versionNo).toBe(2);
    expect(
      waitingQuotation(detail('QUOTATION_SENT', [quotation(2, 'DECLINED'), quotation(1, 'SUPERSEDED')])),
    ).toBeNull();
    expect(waitingQuotation(detail('QUOTATION_SENT', []))).toBeNull();
  });

  it('is null unless the booking is waiting on a quotation', () => {
    for (const status of ['REQUESTED', 'ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED'] as const) {
      expect(waitingQuotation(detail(status, [quotation(1, 'SENT')]))).toBeNull();
    }
  });
});
