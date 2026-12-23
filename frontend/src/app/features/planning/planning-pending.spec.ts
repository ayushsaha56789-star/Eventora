import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { renderFixture, textOf } from '../admin/admin-testing';
import { RsvpPage } from '../rsvp/rsvp.page';
import { plannedEvent, seedSession } from '../team/team-testing';
import { BudgetPage } from './budget.page';
import { ChecklistPage } from './checklist.page';
import { GuestsPage } from './guests.page';
import { InvitationPage } from './invitation.page';

/** What a backend without the planning endpoints answers (Phase 4 not deployed yet). */
const NO_ENDPOINT = fail('NOT_FOUND', 'No endpoint matches this path.');
/** What the backend answers for an event that is missing or someone else's. */
const NO_EVENT = fail('NOT_FOUND', 'Event was not found.');
const NOT_FOUND = { status: 404, statusText: 'Not Found' };

const PAGES = [
  { name: 'budget', page: BudgetPage },
  { name: 'checklist', page: ChecklistPage },
  { name: 'guests', page: GuestsPage },
  { name: 'invitation', page: InvitationPage },
] as const;

describe('planning and RSVP pages on a server without them', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    seedSession('CUSTOMER');
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  /** Answers every request the page makes until it stops asking, and returns what it shows. */
  async function settle<T>(fixture: ComponentFixture<T>, answer: (req: TestRequest) => void): Promise<HTMLElement> {
    let root = await renderFixture(fixture);
    for (let round = 0; round < 5; round++) {
      const open = http.match(() => true);
      if (open.length === 0) break;
      open.forEach(answer);
      root = await renderFixture(fixture);
    }
    return root;
  }

  for (const { name, page } of PAGES) {
    describe(name, () => {
      function create(): ComponentFixture<unknown> {
        const fixture = TestBed.createComponent<unknown>(page);
        fixture.componentRef.setInput('id', '7');
        fixture.detectChanges();
        return fixture;
      }

      it('says the feature arrives with the next server update, not that the event is missing', async () => {
        const writes: string[] = [];
        const root = await settle(create(), (req) => {
          if (req.request.method !== 'GET') writes.push(`${req.request.method} ${req.request.url}`);
          if (req.request.url === '/api/events/7') req.flush(ok(plannedEvent()));
          else if (req.request.url.startsWith('/api/events/7/')) req.flush(NO_ENDPOINT, NOT_FOUND);
          else req.flush(ok([]));
        });

        const status = root.querySelector('ev-pending-feature [role="status"]');
        expect(textOf(status)).toContain('Next server update');
        expect(textOf(status)).toContain('nothing here is saved');
        expect(textOf(root)).not.toContain('Event not found');
        expect(writes).toEqual([]);
      });

      it('still says "event not found" when the server says the event is missing', async () => {
        const root = await settle(create(), (req) => {
          if (req.request.url.startsWith('/api/events/7')) req.flush(NO_EVENT, NOT_FOUND);
          else req.flush(ok([]));
        });

        expect(textOf(root)).toContain('Event not found');
        expect(root.querySelector('ev-pending-feature')).toBeNull();
      });
    });
  }

  describe('the RSVP page', () => {
    const TOKEN = 'r'.repeat(40) + '_-1';

    function open(): ComponentFixture<RsvpPage> {
      const fixture = TestBed.createComponent(RsvpPage);
      fixture.componentRef.setInput('token', TOKEN);
      fixture.detectChanges();
      return fixture;
    }

    it('tells a guest the reply page arrives with the next server update', async () => {
      const root = await settle(open(), (req) => req.flush(NO_ENDPOINT, NOT_FOUND));
      expect(textOf(root.querySelector('ev-pending-feature [role="status"]'))).toContain('Next server update');
      expect(textOf(root)).not.toContain('Invitation not found');
      expect(root.querySelector('form')).toBeNull();
    });

    it('still says "invitation not found" for a link the server does not know', async () => {
      const root = await settle(open(), (req) => req.flush(fail('NOT_FOUND', 'Invitation was not found.'), NOT_FOUND));
      expect(textOf(root)).toContain('Invitation not found');
      expect(root.querySelector('ev-pending-feature')).toBeNull();
    });
  });
});
