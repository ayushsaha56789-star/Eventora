import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { testCategory } from '../../../../testing/fixtures';
import { testProfileForm, testVendorDashboard } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { VendorProfileForm } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { StudioProfilePage } from './studio-profile.page';

const PROFILE_URL = '/api/vendors/me/profile';
const PENDING = fail('NOT_FOUND', 'No endpoint matches this path.');

describe('StudioProfilePage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<StudioProfilePage>;

  /** Resources deliver their values in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function load(profile: VendorProfileForm = testProfileForm()): Promise<HTMLElement> {
    http.expectOne(PROFILE_URL).flush(ok(profile));
    await render();
    http
      .expectOne('/api/categories/vendors')
      .flush(ok([testCategory('djs'), testCategory('lighting'), testCategory('photographers')]));
    return render();
  }

  function field<T extends HTMLElement = HTMLInputElement>(root: HTMLElement, id: string): T {
    const el = root.querySelector<T>(`#${id}`);
    expect(el, `#${id}`).not.toBeNull();
    return el!;
  }

  function type(root: HTMLElement, id: string, value: string): void {
    const input = field<HTMLInputElement | HTMLTextAreaElement>(root, id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  function button(root: HTMLElement, text: string): HTMLButtonElement {
    const found = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(text),
    );
    expect(found, `button "${text}"`).toBeDefined();
    return found!;
  }

  function submit(root: HTMLElement): void {
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
  }

  function expectSave(): TestRequest {
    return http.expectOne((r) => r.method === 'PUT' && r.url === PROFILE_URL);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [StudioProfilePage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudioProfilePage);
    fixture.autoDetectChanges();
  });

  afterEach(() => http.verify());

  it('loads the profile into the form, with the live banner and a link to the public page', async () => {
    const root = await load();

    expect(root.querySelector('h1')?.textContent).toContain('Business profile');
    expect(field(root, 'sp-name').value).toBe('Beat Bazaar DJs');
    expect(field(root, 'sp-phone').value).toBe('9876500000');
    expect(field(root, 'sp-instagram').value).toBe('beatbazaar');
    expect(field(root, 'sp-years').value).toBe('6');
    expect(field<HTMLSelectElement>(root, 'sp-primary').value).toBe('djs');
    expect(root.textContent).toContain('Gurugram');
    expect(root.textContent).toContain('Never shown on your public profile');

    expect(root.textContent).toContain('Your profile is live');
    const publicLink = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('View your public page'),
    );
    expect(publicLink?.getAttribute('href')).toBe('/vendors/beat-bazaar');

    // Nothing changed yet, so there is nothing to save.
    expect(button(root, 'Save profile').disabled).toBe(true);
    expect(button(root, 'Discard changes').disabled).toBe(true);
  });

  it('says a pending profile is waiting for admin review', async () => {
    const root = await load(testProfileForm({ verificationStatus: 'PENDING' }));
    expect(root.textContent).toContain('Waiting for admin review');
    expect(root.textContent).not.toContain('View your public page');
  });

  it('shows the dashboard summary while the profile endpoint is pending', async () => {
    http.expectOne(PROFILE_URL).flush(PENDING, { status: 404, statusText: 'Not Found' });
    await render();
    http.expectOne('/api/vendors/me').flush(ok(testVendorDashboard({ verificationStatus: 'PENDING' })));
    const root = await render();

    expect(root.querySelector('#sp-name')).toBeNull();
    expect(root.textContent).toContain('Profile editing is almost here');
    expect(root.textContent).toContain('Beat Bazaar DJs');
    expect(root.textContent).toContain('Sangeet nights that never stop');
    expect(root.textContent).toContain('Noida');
    expect(root.textContent).toContain('Waiting for admin review');
    expect(root.textContent).toContain('goes live once an admin approves');
    expect(root.querySelector('ev-pending-feature')?.textContent).toContain('Next server update');
  });

  it('shows an error with a retry when the profile fails to load', async () => {
    http.expectOne(PROFILE_URL).flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.querySelector('#sp-name')).toBeNull();
    button(root, 'Try again').click();
    await render();
    root = await load();
    expect(field(root, 'sp-name').value).toBe('Beat Bazaar DJs');
  });

  it('checks the name, phone, website and Instagram before saving, and focuses the first problem', async () => {
    const root = await load();
    type(root, 'sp-name', ' ');
    type(root, 'sp-phone', '12345');
    type(root, 'sp-website', 'http://beat-bazaar.test');
    type(root, 'sp-instagram', 'beat bazaar');
    submit(root);
    await render();

    http.expectNone((r) => r.method === 'PUT');
    expect(field(root, 'sp-name').getAttribute('aria-invalid')).toBe('true');
    expect(root.textContent).toContain('Enter your business name.');
    expect(root.textContent).toContain('Enter a 10-digit Indian mobile number');
    expect(root.textContent).toContain('starting with https://');
    expect(root.textContent).toContain('Use only letters, numbers, dots and underscores');
    expect(field(root, 'sp-phone').getAttribute('aria-describedby')).toContain('sp-phone-error');
    expect(document.activeElement?.id).toBe('sp-name');
  });

  it('saves the changes with the version, cleaned up, and only then says so', async () => {
    const root = await load();
    const notices = TestBed.inject(NoticeService);
    type(root, 'sp-tagline', '  Baraat to after-party  ');
    type(root, 'sp-phone', '+91 98765 43210');
    type(root, 'sp-instagram', '@beatbazaar.live');
    await render();
    expect(root.textContent).toContain('You have unsaved changes');

    button(root, 'Save profile').click();
    await render();
    const req = expectSave();
    expect(req.request.body).toMatchObject({
      businessName: 'Beat Bazaar DJs',
      tagline: 'Baraat to after-party',
      phone: '9876543210',
      instagram: 'beatbazaar.live',
      primaryCategory: 'djs',
      categories: ['djs', 'lighting'],
      serviceAreas: ['Gurugram', 'Noida'],
      cancellationPolicy: null,
      version: 3,
    });
    expect(notices.current()).toBeNull();

    req.flush(
      ok(testProfileForm({ tagline: 'Baraat to after-party', phone: '9876543210', instagram: 'beatbazaar.live', version: 4 })),
    );
    await render();
    expect(notices.current()).toMatchObject({ tone: 'success', key: 'studioProfile.savedNotice' });
    expect(field(root, 'sp-tagline').value).toBe('Baraat to after-party');
    expect(button(root, 'Save profile').disabled).toBe(true);
    expect(root.textContent).toContain('All saved');
  });

  it('shows server field errors next to the fields', async () => {
    const root = await load();
    type(root, 'sp-email', 'owner@beat-bazaar.test');
    await render();
    button(root, 'Save profile').click();
    await render();
    expectSave().flush(fail('VALIDATION_FAILED', 'Check the form.', { email: 'This email is already used.' }), {
      status: 400,
      statusText: 'Bad Request',
    });
    await render();

    expect(field(root, 'sp-email').getAttribute('aria-invalid')).toBe('true');
    expect(root.textContent).toContain('This email is already used.');
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it('starts on a rough area and saves the exact spot when the vendor picks it', async () => {
    const root = await load();
    const area = field(root, 'sp-loc-area');
    const exact = field(root, 'sp-loc-exact');
    expect(area.checked).toBe(true);
    expect(root.textContent).toContain('Rough area (recommended)');
    expect(root.textContent).toContain('never a home');
    expect(field(root, 'sp-address').getAttribute('aria-describedby')).toBe('sp-address-hint sp-private-note');

    exact.click();
    await render();
    expect(root.textContent).toContain('You have unsaved changes');
    button(root, 'Save profile').click();
    await render();
    const req = expectSave();
    expect(req.request.body).toMatchObject({ address: '12 Test Street, Delhi', locationPrecision: 'EXACT', version: 3 });

    req.flush(ok(testProfileForm({ locationPrecision: 'EXACT', version: 4 })));
    await render();
    expect(exact.checked).toBe(true);
    expect(button(root, 'Save profile').disabled).toBe(true);
  });

  it('asks for an address when the exact spot is picked without one, and shows a server error on the choice', async () => {
    const root = await load(testProfileForm({ address: null }));
    expect(root.querySelector('#sp-precision-address')).toBeNull();
    field(root, 'sp-loc-exact').click();
    await render();
    expect(root.querySelector('#sp-precision-address')?.textContent).toContain('Add your business address');

    button(root, 'Save profile').click();
    await render();
    expectSave().flush(
      fail('VALIDATION_FAILED', 'Some fields are invalid.', { locationPrecision: 'Choose AREA (a rough area) or EXACT (the exact spot).' }),
      { status: 400, statusText: 'Bad Request' },
    );
    await render();
    expect(field(root, 'sp-loc-area').getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelector('#sp-precision-error')?.textContent).toContain('Choose AREA');
    expect(field(root, 'sp-precision').getAttribute('aria-describedby')).toBe('sp-precision-error sp-precision-hint');
  });

  it('asks to load the latest version when the profile changed elsewhere', async () => {
    let root = await load();
    type(root, 'sp-tagline', 'Mine');
    await render();
    button(root, 'Save profile').click();
    await render();
    expectSave().flush(fail('CONCURRENT_UPDATE', 'Changed by someone else.'), { status: 409, statusText: 'Conflict' });
    root = await render();

    expect(root.textContent).toContain('Your profile changed somewhere else');
    expect(document.activeElement?.id).toBe('sp-save-error');
    button(root, 'Load latest version').click();
    await render();
    http.expectOne(PROFILE_URL).flush(ok(testProfileForm({ tagline: 'Theirs', version: 4 })));
    root = await render();

    expect(root.textContent).not.toContain('Your profile changed somewhere else');
    expect(field(root, 'sp-tagline').value).toBe('Theirs');
    expect(button(root, 'Save profile').disabled).toBe(true);
  });

  it("says nothing was saved while the save endpoint is pending", async () => {
    const root = await load();
    type(root, 'sp-tagline', 'Mine');
    await render();
    button(root, 'Save profile').click();
    await render();
    expectSave().flush(PENDING, { status: 404, statusText: 'Not Found' });
    await render();

    expect(root.querySelector('#sp-save-pending')?.textContent).toContain('nothing here is saved');
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    expect(root.textContent).toContain('You have unsaved changes');
  });

  it('discards changes back to what the server has', async () => {
    const root = await load();
    type(root, 'sp-tagline', 'Something else');
    await render();
    button(root, 'Discard changes').click();
    await render();

    expect(field(root, 'sp-tagline').value).toBe('Sangeet nights that never stop');
    expect(root.textContent).toContain('Changes discarded');
    expect(button(root, 'Save profile').disabled).toBe(true);
  });

  it('adds and removes service areas, refusing the base city', async () => {
    const root = await load();
    const areas = field(root, 'sp-areas');

    type(root, 'sp-areas', 'delhi');
    areas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await render();
    expect(root.textContent).toContain('delhi is already your base city.');

    type(root, 'sp-areas', 'Faridabad');
    areas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await render();
    expect(root.querySelector('[aria-label="Remove Faridabad"]')).not.toBeNull();

    root.querySelector<HTMLButtonElement>('[aria-label="Remove Gurugram"]')!.click();
    await render();
    expect(root.querySelector('[aria-label="Remove Gurugram"]')).toBeNull();

    button(root, 'Save profile').click();
    await render();
    const req = expectSave();
    expect(req.request.body.serviceAreas).toEqual(['Noida', 'Faridabad']);
    req.flush(ok(testProfileForm({ serviceAreas: ['Noida', 'Faridabad'], version: 4 })));
    await render();
  });

  it('keeps the main category in the list and toggles the others', async () => {
    const root = await load();
    const chip = (code: string) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button.chip')).find((b) =>
        b.textContent?.includes(code.toUpperCase()),
      )!;

    expect(chip('djs').getAttribute('aria-pressed')).toBe('true');
    chip('djs').click();
    await render();
    expect(chip('djs').getAttribute('aria-pressed')).toBe('true');

    chip('photographers').click();
    chip('lighting').click();
    await render();
    expect(chip('photographers').getAttribute('aria-pressed')).toBe('true');
    expect(chip('lighting').getAttribute('aria-pressed')).toBe('false');

    button(root, 'Save profile').click();
    await render();
    const req = expectSave();
    expect(req.request.body.categories).toEqual(['djs', 'photographers']);
    req.flush(ok(testProfileForm({ categories: [testCategory('djs'), testCategory('photographers')], version: 4 })));
    await render();
  });
});
