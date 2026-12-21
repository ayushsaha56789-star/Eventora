import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MyService } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { testCategory } from '../../../../testing/fixtures';
import { testMyService } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { ServiceForm } from './service-form';

const PENDING = fail('NOT_FOUND', 'No endpoint matches this path.');

describe('ServiceForm', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ServiceForm>;
  let root: HTMLElement;
  let saved: MyService[];
  let cancelled: number;

  async function create(service: MyService | null = null, categories = [testCategory('djs'), testCategory('lighting')]) {
    fixture = TestBed.createComponent(ServiceForm);
    fixture.componentRef.setInput('categories', categories);
    fixture.componentRef.setInput('service', service);
    fixture.componentRef.setInput('idPrefix', 'svc');
    saved = [];
    cancelled = 0;
    fixture.componentInstance.saved.subscribe((s) => saved.push(s));
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  function field<T extends HTMLElement = HTMLInputElement>(selector: string): T {
    return root.querySelector(selector) as T;
  }

  function type(selector: string, value: string): void {
    const el = field<HTMLInputElement | HTMLTextAreaElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('input'));
  }

  function choose(selector: string, value: string): void {
    const el = field<HTMLSelectElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('change'));
  }

  async function submit(): Promise<void> {
    // Let the Save button catch up with what was typed (it waits for a change when editing).
    await fixture.whenStable();
    field<HTMLButtonElement>('button[type="submit"]').click();
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('opens on the name, with the main category picked and the service live', async () => {
    await create();

    expect(document.activeElement).toBe(field('#svc-title'));
    expect(field<HTMLSelectElement>('#svc-category').value).toBe('djs');
    expect(field('#svc-active').checked).toBe(true);
    expect(root.textContent).toContain('New service');
    expect(root.textContent).toContain('Add service');
  });

  it('checks the name before calling the server and moves to the first problem', async () => {
    await create();
    field<HTMLSelectElement>('#svc-category').focus();
    await submit();

    expect(field('#svc-title-error').textContent).toContain('Give this service a name.');
    expect(field('#svc-title').getAttribute('aria-invalid')).toBe('true');
    expect(field('#svc-title').getAttribute('aria-describedby')).toBe('svc-title-error');
    expect(document.activeElement).toBe(field('#svc-title'));

    type('#svc-title', ' A ');
    await fixture.whenStable();
    expect(field('#svc-title-error').textContent).toContain('Use at least 2 characters.');
    http.expectNone('/api/services');
  });

  it('adds a service with trimmed text and says so only after the server agrees', async () => {
    await create();
    type('#svc-title', '  Wedding DJ  ');
    choose('#svc-category', 'lighting');
    type('#svc-description', '   ');
    await submit();

    const req = http.expectOne('/api/services');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ title: 'Wedding DJ', description: null, categoryCode: 'lighting', active: true });
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(field<HTMLButtonElement>('button[type="submit"]').textContent).toContain('Saving…');

    req.flush(ok(testMyService(5, { title: 'Wedding DJ', category: testCategory('lighting') })));
    await settle();

    expect(saved.map((s) => s.id)).toEqual([5]);
    expect(TestBed.inject(NoticeService).current()).toEqual(
      expect.objectContaining({ tone: 'success', key: 'studioServices.notice.serviceAdded', params: { title: 'Wedding DJ' } }),
    );
  });

  it('edits a service once something changed, and admits a save the server cannot take yet', async () => {
    await create(testMyService(3, { title: 'Wedding DJ', description: 'Loud.' }));
    const save = field<HTMLButtonElement>('button[type="submit"]');
    expect(root.textContent).toContain('Edit service');
    expect(field('#svc-title').value).toBe('Wedding DJ');
    expect(save.disabled).toBe(true);

    field('#svc-active').click();
    await fixture.whenStable();
    expect(save.disabled).toBe(false);
    expect(root.textContent).toContain('Paused: hidden from customers');
    await submit();

    const req = http.expectOne('/api/services/3');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ title: 'Wedding DJ', description: 'Loud.', categoryCode: 'djs', active: false });
    req.flush(PENDING, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(root.textContent).toContain('Not saved yet.');
    expect(root.textContent).toContain('nothing here is saved');
    expect(document.activeElement).toBe(field('[data-form-alert]'));
    expect(saved).toEqual([]);
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it("shows the server's word under the field it is about", async () => {
    await create();
    type('#svc-title', 'Wedding DJ');
    await submit();

    http
      .expectOne('/api/services')
      .flush(fail('VALIDATION_FAILED', 'Check the form.', { title: 'You already have a service with this name.' }), {
        status: 400,
        statusText: 'Bad Request',
      });
    await settle();

    expect(field('#svc-title-error').textContent).toContain('You already have a service with this name.');
    expect(field('#svc-title').getAttribute('aria-invalid')).toBe('true');
    expect(saved).toEqual([]);
  });

  it('asks for a new category when the old one is no longer on the profile', async () => {
    await create(testMyService(3, { category: testCategory('decor') }));

    expect(field<HTMLSelectElement>('#svc-category').value).toBe('decor');
    expect(field('#svc-category-error').textContent).toContain('no longer on your business profile');
    type('#svc-title', 'Renamed');
    await submit();
    http.expectNone('/api/services/3');
    expect(document.activeElement).toBe(field('#svc-category'));

    choose('#svc-category', 'djs');
    await fixture.whenStable();
    expect(field('#svc-category-error')).toBeNull();
  });

  it('closes on Escape or Cancel', async () => {
    await create();
    field('#svc-title').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const cancel = Array.from(root.querySelectorAll<HTMLButtonElement>('button[type="button"]')).find((b) =>
      b.textContent?.includes('Cancel'),
    );
    cancel?.click();
    expect(cancelled).toBe(2);
  });
});
