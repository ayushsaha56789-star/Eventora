import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { InvitationCard, InvitationView } from './invitation-card';

function view(changes: Partial<InvitationView>): InvitationView {
  return {
    templateCode: 'festive',
    title: "Ananya's birthday party",
    hostNames: null,
    message: null,
    venueText: null,
    dressCode: null,
    rsvpDeadline: null,
    eventType: 'Birthday',
    eventTypeCode: 'birthday',
    date: '2027-02-14',
    startTime: null,
    endTime: null,
    city: 'Pune',
    demo: false,
    ...changes,
  };
}

describe('InvitationCard event type', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestUi()] }));

  async function eyebrow(v: InvitationView, lang: 'en' | 'hi'): Promise<string | undefined> {
    await firstValueFrom(TestBed.inject(TranslateService).use(lang));
    const fixture = TestBed.createComponent(InvitationCard);
    fixture.componentRef.setInput('view', v);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('.eyebrow')?.textContent?.trim();
  }

  it("shows a listed event type in the reader's language", async () => {
    expect(await eyebrow(view({}), 'hi')).toBe('जन्मदिन');
    expect(await eyebrow(view({}), 'en')).toBe('Birthday');
  });

  it("shows the host's own event type, and a type without a code, as written", async () => {
    expect(await eyebrow(view({ eventType: 'Annual kitty party', eventTypeCode: null }), 'hi')).toBe('Annual kitty party');
  });
});
