import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { Booking } from '../../core/api/api.models';
import { MyComplaint } from '../../core/api/complaints.models';
import { NoticeService } from '../../core/notice/notice.service';
import { buttonNamed, pageOf, renderFixture, textOf, typeInto } from '../admin/admin-testing';
import { ComplaintsPage } from './complaints.page';

function myComplaint(id: number, changes: Partial<MyComplaint> = {}): MyComplaint {
  return {
    id,
    subject: `Problem ${id}`,
    description: 'The vendor has not replied for a week.',
    status: 'OPEN',
    bookingId: 40 + id,
    bookingRef: `EVB-2027-00${40 + id}`,
    otherPartyName: 'Beat Bazaar DJs',
    resolution: null,
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
    ...changes,
  };
}

/** Only the fields the picker reads. */
function pickerBooking(id: number, vendor: string, customer: string): Booking {
  return {
    id,
    bookingRef: `EVB-2027-00${id}`,
    date: '2027-01-09',
    vendor: { businessName: vendor },
    customer: { name: customer },
  } as unknown as Booking;
}

describe('ComplaintsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ComplaintsPage>;

  function create(inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(ComplaintsPage);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectMine(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/complaints/mine');
  }

  function expectBookings(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/bookings');
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ComplaintsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the user’s complaints with their status and the admin’s reply', async () => {
    create();
    const req = expectMine();
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('10');
    req.flush(
      ok(
        pageOf([
          myComplaint(1),
          myComplaint(2, { status: 'RESOLVED', resolution: 'We spoke to the vendor; they will call you today.', bookingId: null, bookingRef: null }),
        ]),
      ),
    );
    const root = await renderFixture(fixture);

    const items = Array.from(root.querySelectorAll('li'));
    expect(textOf(items[0])).toContain('Problem 1');
    expect(textOf(items[0])).toContain('Open');
    expect(textOf(items[0])).toContain('Waiting for an admin to pick this up.');
    expect(items[0].querySelector('a')?.getAttribute('href')).toBe('/app/bookings/41');
    expect(textOf(items[1])).toContain('Resolved');
    expect(textOf(items[1])).toContain('Reply from the Eventora team We spoke to the vendor; they will call you today.');
    expect(items[1].querySelector('a')).toBeNull();
    // The form stays closed, so the bookings aren't fetched.
    expect(root.querySelector('form')).toBeNull();
  });

  it('links a vendor’s complaints to the vendor booking pages', async () => {
    create({ viewer: 'VENDOR' });
    expectMine().flush(ok(pageOf([myComplaint(1)])));
    const root = await renderFixture(fixture);
    expect(root.querySelector('li a')?.getAttribute('href')).toBe('/vendor/bookings/41');
  });

  it('shows an empty state', async () => {
    create();
    expectMine().flush(ok(pageOf([])));
    const root = await renderFixture(fixture);
    expect(textOf(root)).toContain('No complaints yet');
  });

  it('says plainly when this server has no complaints API yet', async () => {
    create();
    expectMine().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("Complaints aren't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    expectMine().flush(ok(pageOf([myComplaint(1)])));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Problem 1');
  });

  it('opens the form with the user’s bookings to choose from', async () => {
    create({ viewer: 'VENDOR' });
    expectMine().flush(ok(pageOf([])));
    let root = await renderFixture(fixture);

    buttonNamed(root, 'Report a problem').click();
    fixture.detectChanges();
    const req = expectBookings();
    expect(req.request.params.get('size')).toBe('50');
    req.flush(ok(pageOf([pickerBooking(41, 'Beat Bazaar DJs', 'Asha Verma')])));
    root = await renderFixture(fixture);

    const options = Array.from(root.querySelectorAll('#complaint-booking option')).map((o) => textOf(o));
    expect(options[0]).toBe('Not about one booking');
    // A vendor sees the customer's name.
    expect(options[1]).toContain('EVB-2027-0041 · Asha Verma');
  });

  it('opens with the linked booking chosen', async () => {
    create({ booking: '41' });
    expectMine().flush(ok(pageOf([])));
    expectBookings().flush(ok(pageOf([pickerBooking(40, 'Shutter Tales', 'Asha'), pickerBooking(41, 'Beat Bazaar DJs', 'Asha')])));
    const root = await renderFixture(fixture);
    await renderFixture(fixture);

    expect((root.querySelector('#complaint-booking') as HTMLSelectElement).value).toBe('41');
  });

  it('checks the form before sending', async () => {
    create({ booking: '41' });
    expectMine().flush(ok(pageOf([])));
    expectBookings().flush(ok(pageOf([])));
    let root = await renderFixture(fixture);

    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Write a short subject.');
    expect(textOf(root)).toContain('Describe the problem.');

    typeInto(root.querySelector('#complaint-subject') as HTMLInputElement, 'Late');
    typeInto(root.querySelector('#complaint-description') as HTMLTextAreaElement, '   too short   ');
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Write at least 10 characters so the team can help.');
  });

  it('sends a complaint, then reloads the list', async () => {
    create();
    expectMine().flush(ok(pageOf([])));
    let root = await renderFixture(fixture);
    const notices = TestBed.inject(NoticeService);

    buttonNamed(root, 'Report a problem').click();
    fixture.detectChanges();
    expectBookings().flush(ok(pageOf([pickerBooking(41, 'Beat Bazaar DJs', 'Asha')])));
    root = await renderFixture(fixture);

    typeInto(root.querySelector('#complaint-booking') as HTMLSelectElement, '41');
    typeInto(root.querySelector('#complaint-subject') as HTMLInputElement, '  DJ did not arrive  ');
    typeInto(root.querySelector('#complaint-description') as HTMLTextAreaElement, '  The DJ never came to the sangeet.  ');
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));

    const post = http.expectOne('/api/complaints');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ bookingId: 41, subject: 'DJ did not arrive', description: 'The DJ never came to the sangeet.' });
    post.flush(ok(myComplaint(9)));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('complaints.raised');
    expectMine().flush(ok(pageOf([myComplaint(9)])));
    root = await renderFixture(fixture);
    expect(root.querySelector('form')).toBeNull();
    expect(textOf(root)).toContain('Problem 9');
  });

  it('sends no booking for a general complaint, and says so when the server can’t take it', async () => {
    create();
    expectMine().flush(ok(pageOf([])));
    let root = await renderFixture(fixture);

    buttonNamed(root, 'Report a problem').click();
    fixture.detectChanges();
    expectBookings().flush(ok(pageOf([])));
    root = await renderFixture(fixture);

    typeInto(root.querySelector('#complaint-subject') as HTMLInputElement, 'Site is slow');
    typeInto(root.querySelector('#complaint-description') as HTMLTextAreaElement, 'Pages take a long time to open.');
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const post = http.expectOne('/api/complaints');
    expect(post.request.body.bookingId).toBeNull();
    post.flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    root = await renderFixture(fixture);

    expect(textOf(root.querySelector('[role="alert"]'))).toContain("Complaints can't be sent on this server yet.");
    expect(root.querySelector('form')).not.toBeNull();
  });
});
