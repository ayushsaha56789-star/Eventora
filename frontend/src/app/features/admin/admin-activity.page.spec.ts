import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminActivity } from '../../core/api/admin.models';
import { ACTIVITY_ACTIONS, ACTIVITY_TARGETS, AdminActivityPage, detailText } from './admin-activity.page';
import { activity, buttonNamed, pageOf, renderFixture, seedAdminSession, textOf, typeInto } from './admin-testing';

describe('AdminActivityPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminActivityPage>;

  function create(params: { action?: string; target?: string; page?: string } = {}): void {
    fixture = TestBed.createComponent(AdminActivityPage);
    for (const [name, value] of Object.entries(params)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function expectLog(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/activity-logs');
  }

  async function load(rows: AdminActivity[], changes = {}): Promise<HTMLElement> {
    expectLog().flush(ok(pageOf(rows, changes)));
    return renderFixture(fixture);
  }

  function entry(root: HTMLElement, id: number): HTMLElement {
    const li = root.querySelector<HTMLElement>(`li[data-activity="${id}"]`);
    if (!li) {
      throw new Error(`No entry ${id}`);
    }
    return li;
  }

  function select(root: HTMLElement): HTMLSelectElement {
    return root.querySelector('select#activity-action') as HTMLSelectElement;
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminActivityPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lists each entry with when, who, what, details and IP address', async () => {
    create();
    const req = expectLog();
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe('20');
    expect(req.request.params.has('action')).toBe(false);
    expect(req.request.params.has('targetType')).toBe(false);
    req.flush(ok(pageOf([activity(1, { details: { reason: 'Missing photos', changes: { a: 1 }, extraNote: ['x', 'y'] } })])));
    const root = await renderFixture(fixture);

    expect(textOf(root)).toContain('Entries: 1');
    const row = entry(root, 1);
    expect(textOf(row.querySelector('[data-action]'))).toBe('Vendor approved');
    expect(textOf(row)).toContain('Vendor');
    const link = row.querySelector('[data-target] a') as HTMLAnchorElement;
    expect(textOf(link)).toBe('Studio 5');
    expect(link.getAttribute('href')).toBe('/admin/vendors/5');
    expect(textOf(row)).toContain('By Meera Admin');
    expect(textOf(row)).toContain('IP 127.0.0.1');
    expect(textOf(row)).toContain('20 Dec 2026, 3:30 pm');
    expect(row.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-20T10:00:00Z');
    expect(textOf(row.querySelector('time'))).not.toBe('');

    const details = Array.from(row.querySelectorAll('dt')).map((dt) => `${textOf(dt)}=${textOf(dt.nextElementSibling)}`);
    expect(details).toEqual(['Reason=Missing photos', 'Changes={"a":1}', 'extraNote=x, y']);
  });

  it('falls back to the raw code for actions and targets it has no label for', async () => {
    create();
    const root = await load([
      activity(2, { action: 'SOMETHING_NEW', targetType: 'GADGET', targetId: null, targetLabel: null, admin: null, ipAddress: null }),
    ]);
    const row = entry(root, 2);

    expect(textOf(row.querySelector('[data-action]'))).toBe('SOMETHING_NEW');
    expect(textOf(row)).toContain('GADGET');
    expect(textOf(row.querySelector('[data-target]'))).toBe('Not recorded');
    expect(textOf(row)).toContain('Admin not recorded');
    expect(textOf(row)).not.toContain('IP');
    expect(row.querySelector('dl')).toBeNull();
  });

  it('links only vendor targets, and shows the id when the name is gone', async () => {
    create();
    const root = await load([
      activity(3, { action: 'USER_SUSPENDED', targetType: 'USER', targetId: 8, targetLabel: 'user8@example.com' }),
      activity(4, { action: 'COMPLAINT_CLOSED', targetType: 'COMPLAINT', targetId: 9, targetLabel: null }),
      activity(5, { targetLabel: null, targetId: 12 }),
      activity(6, { action: 'SETTINGS_UPDATED', targetType: 'SETTING', targetId: null, targetLabel: 'site.notice' }),
    ]);

    expect(entry(root, 3).querySelector('[data-target] a')).toBeNull();
    expect(textOf(entry(root, 3))).toContain('User suspended');
    expect(textOf(entry(root, 3).querySelector('[data-target]'))).toBe('user8@example.com');
    expect(textOf(entry(root, 4).querySelector('[data-target]'))).toBe('#9');
    const vendor = entry(root, 5).querySelector('[data-target] a') as HTMLAnchorElement;
    expect(textOf(vendor)).toBe('#12');
    expect(vendor.getAttribute('href')).toBe('/admin/vendors/12');
    expect(textOf(entry(root, 6))).toContain('Settings changed');
    expect(textOf(entry(root, 6).querySelector('[data-target]'))).toBe('site.notice');
  });

  it('sends the action, target and page from the address bar', async () => {
    create({ action: 'REVIEW_HIDDEN', target: 'REVIEW', page: '2' });
    const req = expectLog();
    expect(req.request.params.get('action')).toBe('REVIEW_HIDDEN');
    expect(req.request.params.get('targetType')).toBe('REVIEW');
    expect(req.request.params.get('page')).toBe('1');
    req.flush(ok(pageOf([activity(1, { action: 'REVIEW_HIDDEN', targetType: 'REVIEW' })], { page: 1, totalPages: 3, totalItems: 41 })));
    const root = await renderFixture(fixture);

    expect(select(root).value).toBe('REVIEW_HIDDEN');
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Review');
    expect(textOf(root)).toContain('Page 2 of 3');
  });

  it('ignores an action or target it does not know', () => {
    create({ action: 'DROP_TABLES', target: 'PLANET' });
    const req = expectLog();
    expect(req.request.params.has('action')).toBe(false);
    expect(req.request.params.has('targetType')).toBe(false);
    req.flush(ok(pageOf([])));
  });

  it('offers every known action, labelled, and writes the choice to the address bar', async () => {
    create();
    const root = await load([activity(1)]);
    const options = Array.from(select(root).options);

    expect(options.map((o) => o.value)).toEqual(['', ...ACTIVITY_ACTIONS]);
    expect(textOf(options[0])).toBe('All actions');
    for (const option of options.slice(1)) {
      expect(textOf(option)).not.toBe(option.value);
    }

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    typeInto(select(root), 'USER_SUSPENDED');
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { action: 'USER_SUSPENDED', page: null },
      queryParamsHandling: 'merge',
    });
    typeInto(select(root), '');
    expect(navigate).toHaveBeenLastCalledWith([], { queryParams: { action: null, page: null }, queryParamsHandling: 'merge' });
  });

  it('offers a chip for each target type, after All', async () => {
    create();
    const root = await load([activity(1)]);
    const chips = Array.from(root.querySelectorAll<HTMLAnchorElement>('nav a')).map((a) => textOf(a));
    expect(chips.slice(0, ACTIVITY_TARGETS.length + 1)).toEqual([
      'All',
      'Vendor',
      'User',
      'Category',
      'Review',
      'Complaint',
      'Setting',
    ]);
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('All');
  });

  it('shows an empty log, and a different message when filters match nothing', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No admin activity yet');
    expect(textOf(root)).not.toContain('Clear filters');

    fixture.componentRef.setInput('target', 'USER');
    fixture.detectChanges();
    root = await load([]);
    expect(textOf(root)).toContain('No activity matches these filters');
    const clear = Array.from(root.querySelectorAll('a')).find((a) => textOf(a) === 'Clear filters');
    expect(clear).toBeDefined();
  });

  it('says plainly when this server has no audit log API yet', async () => {
    create();
    expectLog().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    root = await load([activity(1)]);
    expect(textOf(root)).toContain('Studio 5');
  });

  it('offers a retry when the log fails to load', async () => {
    create();
    expectLog().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(textOf(root)).not.toContain("isn't available on this server");
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectLog().flush(ok(pageOf([])));
  });
});

describe('activity code lists', () => {
  it('has the sixteen actions and six target types', () => {
    expect(ACTIVITY_ACTIONS.length).toBe(16);
    expect(new Set(ACTIVITY_ACTIONS).size).toBe(16);
    expect([...ACTIVITY_TARGETS]).toEqual(['VENDOR', 'USER', 'CATEGORY', 'REVIEW', 'COMPLAINT', 'SETTING']);
  });

  it('writes detail values as text', () => {
    expect(detailText('Late reply')).toBe('Late reply');
    expect(detailText(3)).toBe('3');
    expect(detailText(false)).toBe('false');
    expect(detailText(null)).toBe('—');
    expect(detailText(['a', 2])).toBe('a, 2');
    expect(detailText({ from: 'OPEN', to: 'CLOSED' })).toBe('{"from":"OPEN","to":"CLOSED"}');
  });
});
