import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MyPackage } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { testMyPackage } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { PackageForm } from './package-form';

const PENDING = fail('NOT_FOUND', 'No endpoint matches this path.');

describe('PackageForm', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PackageForm>;
  let root: HTMLElement;
  let saved: MyPackage[];

  async function create(pkg: MyPackage | null = null) {
    fixture = TestBed.createComponent(PackageForm);
    fixture.componentRef.setInput('serviceId', 3);
    fixture.componentRef.setInput('serviceTitle', 'Wedding DJ');
    fixture.componentRef.setInput('pkg', pkg);
    fixture.componentRef.setInput('idPrefix', 'pkg');
    saved = [];
    fixture.componentInstance.saved.subscribe((p) => saved.push(p));
    root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  function field<T extends HTMLElement = HTMLInputElement>(selector: string): T {
    return root.querySelector(selector) as T;
  }

  function text(selector: string): string {
    return field(selector)?.textContent?.trim() ?? '';
  }

  async function type(selector: string, value: string): Promise<void> {
    const el = field<HTMLInputElement | HTMLTextAreaElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    el.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  async function choose(selector: string, value: string): Promise<void> {
    const el = field<HTMLSelectElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  async function click(selector: string): Promise<void> {
    field<HTMLButtonElement>(selector).click();
    await fixture.whenStable();
  }

  async function submit(): Promise<void> {
    await fixture.whenStable();
    await click('button[type="submit"]');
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

  it('opens on the name, says which service it goes in, and starts as a flat, live price', async () => {
    await create();

    expect(document.activeElement).toBe(field('#pkg-name'));
    expect(root.textContent).toContain('New package');
    expect(root.textContent).toContain('In Wedding DJ');
    expect(field<HTMLSelectElement>('#pkg-unit').value).toBe('FIXED');
    expect(text('#pkg-unit-hint')).toBe('One price for the whole package.');
    expect(field('#pkg-active').checked).toBe(true);
    expect(root.textContent).not.toContain('Changes apply to new bookings only');
  });

  it('needs a name and a price before calling the server', async () => {
    await create();
    field('#pkg-price').focus();
    await submit();

    expect(text('#pkg-name-error')).toBe('Give this package a name.');
    expect(text('#pkg-price-error')).toBe('Enter the price.');
    expect(field('#pkg-price').getAttribute('aria-invalid')).toBe('true');
    expect(field('#pkg-price').getAttribute('aria-describedby')).toContain('pkg-price-error');
    expect(document.activeElement).toBe(field('#pkg-name'));
    http.expectNone('/api/packages');
  });

  it('explains prices, guest numbers and hours that do not fit', async () => {
    await create();

    await type('#pkg-price', '0');
    expect(text('#pkg-price-error')).toBe('Enter ₹1 or more.');
    await type('#pkg-price', '12.345');
    expect(text('#pkg-price-error')).toContain('two decimal places');

    await type('#pkg-min-guests', '200');
    await type('#pkg-max-guests', '100');
    expect(text('#pkg-max-guests-error')).toBe("The most guests can't be fewer than the fewest guests.");
    // Lowering the minimum puts the pair back in order without touching the maximum.
    await type('#pkg-min-guests', '50');
    expect(field('#pkg-max-guests-error')).toBeNull();
    await type('#pkg-max-guests', '200000');
    expect(text('#pkg-max-guests-error')).toBe('Enter 1,00,000 or less.');

    await type('#pkg-duration', '2.25');
    expect(text('#pkg-duration-error')).toBe('Use whole or half hours, like 3 or 3.5.');
    await type('#pkg-duration', '2.5');
    expect(field('#pkg-duration-error')).toBeNull();
  });

  it("previews the package's own price with its unit", async () => {
    await create();
    expect(root.textContent).not.toContain('Customers will see');

    await type('#pkg-price', '650');
    await choose('#pkg-unit', 'PER_GUEST');

    expect(root.textContent).toContain('Customers will see');
    expect(root.textContent).toContain('₹650 / guest');
    expect(text('#pkg-unit-hint')).toBe('Multiplied by the number of guests at booking.');
  });

  it('adds a package with its inclusions, dropping empty lines, and says so after the server agrees', async () => {
    await create();
    await type('#pkg-name', '  Sangeet Starter ');
    await type('#pkg-price', '45000');
    await choose('#pkg-unit', 'PER_DAY');
    await type('#pkg-min-guests', '50');
    await type('#pkg-duration', '4.5');

    await click('#pkg-add-inclusion');
    expect(document.activeElement).toBe(field('#pkg-inclusion-0'));
    await type('#pkg-inclusion-0', ' DJ console ');
    field('#pkg-inclusion-0').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(document.activeElement).toBe(field('#pkg-inclusion-1'));
    await click('#pkg-add-inclusion');
    await type('#pkg-inclusion-2', 'Two speakers');
    expect(root.querySelectorAll('[id^="pkg-inclusion-"]:not([id$="-error"])').length).toBe(3);

    await submit();
    const req = http.expectOne('/api/packages');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      serviceId: 3,
      name: 'Sangeet Starter',
      description: null,
      price: 45_000,
      priceUnit: 'PER_DAY',
      minGuests: 50,
      maxGuests: null,
      durationHours: 4.5,
      inclusions: ['DJ console', 'Two speakers'],
      extraCharges: null,
      cancellationPolicy: null,
      active: true,
    });
    expect(TestBed.inject(NoticeService).current()).toBeNull();

    req.flush(ok(testMyPackage(40, { name: 'Sangeet Starter', price: 45_000, priceUnit: 'PER_DAY' })));
    await settle();

    expect(saved.map((p) => p.id)).toEqual([40]);
    expect(TestBed.inject(NoticeService).current()).toEqual(
      expect.objectContaining({ tone: 'success', key: 'studioServices.notice.packageAdded', params: { name: 'Sangeet Starter' } }),
    );
  });

  it('edits a package, keeps the cursor near a removed line, and admits a save the server cannot take yet', async () => {
    await create(testMyPackage(31, { name: 'Full Night', price: 60_000, inclusions: ['Console', 'Lights'] }));

    expect(root.textContent).toContain('Edit package');
    expect(root.textContent).toContain('Changes apply to new bookings only');
    expect(field('#pkg-name').value).toBe('Full Night');
    expect(field('#pkg-price').value).toBe('60000');
    expect(field('#pkg-inclusion-1').value).toBe('Lights');

    await click('[aria-label="Remove item 2"]');
    expect(field('#pkg-inclusion-1')).toBeNull();
    expect(document.activeElement).toBe(field('#pkg-inclusion-0'));

    await submit();
    const req = http.expectOne('/api/packages/31');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(expect.objectContaining({ serviceId: 3, name: 'Full Night', inclusions: ['Console'] }));
    req.flush(PENDING, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(root.textContent).toContain('Not saved yet.');
    expect(document.activeElement).toBe(field('[data-form-alert]'));
    expect(saved).toEqual([]);
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it("puts the server's word under the inclusion it is about", async () => {
    await create(testMyPackage(31, { inclusions: ['Console', 'Lights'] }));
    await type('#pkg-inclusion-1', 'Lights, smoke and confetti');
    await submit();

    http
      .expectOne('/api/packages/31')
      .flush(fail('VALIDATION_FAILED', 'Check the form.', { 'inclusions[1]': 'Confetti is not allowed at this venue.' }), {
        status: 400,
        statusText: 'Bad Request',
      });
    await settle();

    expect(text('#pkg-inclusion-1-error')).toBe('Confetti is not allowed at this venue.');
    expect(field('#pkg-inclusion-1').getAttribute('aria-invalid')).toBe('true');
    expect(saved).toEqual([]);
  });
});
