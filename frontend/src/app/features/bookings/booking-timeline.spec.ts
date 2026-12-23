import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { BookingHistoryEntry } from '../../core/api/api.models';
import { BookingTimeline, systemNote } from './booking-timeline';

function entry(changes: Partial<BookingHistoryEntry>): BookingHistoryEntry {
  return {
    fromStatus: 'REQUESTED',
    toStatus: 'QUOTATION_SENT',
    changedBy: 'VENDOR',
    note: null,
    createdAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

describe('systemNote', () => {
  it("reads the server's note codes, with the customer's reason as written", () => {
    expect(systemNote(entry({ noteCode: 'QUOTATION_SENT', quotationVersion: 3 }))).toEqual({
      key: 'bookings.timeline.note.quotationSent',
      version: '3',
      reason: null,
    });
    expect(systemNote(entry({ toStatus: 'ACCEPTED', noteCode: 'QUOTATION_ACCEPTED', quotationVersion: 2 }))).toEqual({
      key: 'bookings.timeline.note.quotationAccepted',
      version: '2',
      reason: null,
    });
    expect(
      systemNote(entry({ toStatus: 'REJECTED', noteCode: 'QUOTATION_DECLINED', quotationVersion: 1, note: 'Quotation v9 sent' })),
    ).toEqual({ key: 'bookings.timeline.note.quotationDeclined', version: '1', reason: 'Quotation v9 sent' });
    expect(
      systemNote(entry({ toStatus: 'REJECTED', noteCode: 'QUOTATION_DECLINED', quotationVersion: 1, note: '  ' }))?.reason,
    ).toBeNull();
    // A code this version doesn't know, or one without its version, leaves the note as written.
    expect(systemNote(entry({ noteCode: 'SOMETHING_NEW' as never, quotationVersion: 1, note: 'Hello' }))).toBeNull();
    expect(systemNote(entry({ noteCode: 'QUOTATION_SENT', quotationVersion: null }))).toBeNull();
  });

  it('reads the English notes older servers wrote when a quotation is sent, accepted or declined', () => {
    expect(systemNote(entry({ toStatus: 'QUOTATION_SENT', note: 'Quotation v1 sent' }))).toEqual({
      key: 'bookings.timeline.note.quotationSent',
      version: '1',
      reason: null,
    });
    expect(systemNote(entry({ toStatus: 'ACCEPTED', note: 'Quotation v12 accepted' }))).toEqual({
      key: 'bookings.timeline.note.quotationAccepted',
      version: '12',
      reason: null,
    });
    expect(systemNote(entry({ toStatus: 'REJECTED', note: 'Quotation v2 declined: Over our budget.\nSorry!' }))).toEqual({
      key: 'bookings.timeline.note.quotationDeclined',
      version: '2',
      reason: 'Over our budget.\nSorry!',
    });
  });

  it('leaves notes people typed as they are', () => {
    for (const note of ['Quotation v1 sent, please check', 'quotation v1 sent', 'We moved the date.', 'Quotation v sent', '']) {
      expect(systemNote(entry({ toStatus: 'QUOTATION_SENT', note }))).toBeNull();
    }
    expect(systemNote(entry({ toStatus: 'QUOTATION_SENT', note: null }))).toBeNull();
  });

  it('only reads a note on the status change the server writes it for', () => {
    expect(systemNote(entry({ toStatus: 'CANCELLED', note: 'Quotation v1 sent' }))).toBeNull();
    expect(systemNote(entry({ toStatus: 'REJECTED', note: 'Quotation v1 accepted' }))).toBeNull();
  });
});

describe('BookingTimeline in Hindi', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
  });

  it("shows the server's quotation notes in Hindi and typed notes as typed", async () => {
    const fixture = TestBed.createComponent(BookingTimeline);
    fixture.componentRef.setInput('viewer', 'CUSTOMER');
    fixture.componentRef.setInput('history', [
      entry({ fromStatus: null, toStatus: 'REQUESTED', changedBy: 'CUSTOMER' }),
      entry({ toStatus: 'QUOTATION_SENT', note: 'Quotation v1 sent' }),
      entry({ fromStatus: 'QUOTATION_SENT', toStatus: 'REJECTED', changedBy: 'CUSTOMER', note: 'Quotation v1 declined: Over our budget.' }),
      entry({ fromStatus: 'REJECTED', toStatus: 'CANCELLED', changedBy: 'VENDOR', note: 'Quotation v1 sent' }),
      entry({ toStatus: 'QUOTATION_SENT', noteCode: 'QUOTATION_SENT', quotationVersion: 2 }),
    ]);
    await fixture.whenStable();
    const items = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')].map((li) => li.textContent!.replace(/\s+/g, ' '));

    expect(items[1]).toContain('कोटेशन v1 भेजा गया।');
    expect(items[1]).not.toContain('Quotation');
    expect(items[2]).toContain('कोटेशन v1 अस्वीकार किया गया।');
    expect(items[2]).toContain('“Over our budget.”');
    expect(items[2]).not.toContain('declined');
    expect(items[3]).toContain('“Quotation v1 sent”');
    expect(items[4]).toContain('कोटेशन v2 भेजा गया।');
    expect(items[4]).not.toContain('“');
  });
});
