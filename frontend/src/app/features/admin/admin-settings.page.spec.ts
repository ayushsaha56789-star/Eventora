import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { PlatformSetting } from '../../core/api/admin.models';
import { ApiError } from '../../core/api/api-error';
import { NoticeService } from '../../core/notice/notice.service';
import { buttonNamed, renderFixture, seedAdminSession, setting, textOf, typeInto } from './admin-testing';
import { AdminSettingsPage, settingFieldErrors, settingProblem } from './admin-settings.page';

const EXPIRY = 'bookings.autoExpireDays';
const VISIBLE = 'marketplace.newVendorsVisible';
const NOTICE = 'site.notice';

function settings(): PlatformSetting[] {
  return [
    setting(EXPIRY, {
      type: 'NUMBER',
      value: '7',
      min: 1,
      max: 30,
      description: 'Days before an unanswered request expires',
      updatedAt: '2026-12-20T10:00:00Z',
      updatedBy: 'Meera Admin',
    }),
    setting(VISIBLE, { type: 'BOOLEAN', value: 'false', description: 'Show new vendors before review' }),
    setting(NOTICE, { type: 'TEXT', value: '', maxLength: 20, description: 'Banner text for every page' }),
  ];
}

describe('AdminSettingsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminSettingsPage>;

  function create(): void {
    fixture = TestBed.createComponent(AdminSettingsPage);
    fixture.detectChanges();
  }

  function expectList(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/admin/settings');
  }

  function expectSave(): TestRequest {
    return http.expectOne((r) => r.method === 'PUT' && r.url === '/api/admin/settings');
  }

  async function load(list: PlatformSetting[] = settings()): Promise<HTMLElement> {
    expectList().flush(ok(list));
    return renderFixture(fixture);
  }

  function card(root: HTMLElement, key: string): HTMLElement {
    const li = root.querySelector<HTMLElement>(`li[data-setting="${key}"]`);
    if (!li) {
      throw new Error(`No setting ${key}`);
    }
    return li;
  }

  function field(root: HTMLElement, key: string): HTMLInputElement {
    return card(root, key).querySelector('input') as HTMLInputElement;
  }

  function saveButton(root: HTMLElement): HTMLButtonElement {
    return root.querySelector('button[type="submit"]') as HTMLButtonElement;
  }

  function submit(root: HTMLElement): void {
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminSettingsPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lists each setting with its description, key and last change, and an editor for its type', async () => {
    create();
    const root = await load();

    const expiry = card(root, EXPIRY);
    expect(textOf(expiry)).toContain('Days before an unanswered request expires');
    expect(textOf(expiry)).toContain(EXPIRY);
    expect(textOf(expiry)).toContain('Last changed 20 Dec 2026');
    expect(textOf(expiry)).toContain('by Meera Admin');
    expect(textOf(expiry)).toContain('A whole number from 1 to 30');
    expect(field(root, EXPIRY).value).toBe('7');
    expect(field(root, EXPIRY).getAttribute('inputmode')).toBe('numeric');

    const visible = card(root, VISIBLE);
    expect(textOf(visible)).toContain('Not changed yet');
    const toggle = field(root, VISIBLE);
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.checked).toBe(false);
    expect(textOf(visible)).toContain('Off');

    expect(field(root, NOTICE).getAttribute('maxlength')).toBe('20');
    expect(textOf(card(root, NOTICE))).toContain('0 / 20 characters');

    // Each editor is named by its description.
    const label = root.querySelector(`label[for="${field(root, EXPIRY).id}"]`);
    expect(textOf(label)).toBe('Days before an unanswered request expires');

    expect(saveButton(root).disabled).toBe(true);
    expect(textOf(root)).toContain('No unsaved changes');
  });

  it('sends only the settings that changed, then confirms and reloads', async () => {
    create();
    let root = await load();
    const notices = TestBed.inject(NoticeService);

    typeInto(field(root, EXPIRY), '14');
    field(root, VISIBLE).click();
    root = await renderFixture(fixture);

    expect(textOf(root)).toContain('Unsaved changes: 2');
    expect(textOf(card(root, VISIBLE))).toContain('Changed. Saved value: Off');
    expect(textOf(card(root, EXPIRY))).toContain('Changed. Saved value: 7');
    expect(card(root, NOTICE).querySelector('[data-changed]')).toBeNull();
    expect(saveButton(root).disabled).toBe(false);

    submit(root);
    const put = expectSave();
    expect(put.request.body).toEqual({ values: { [EXPIRY]: '14', [VISIBLE]: 'true' } });
    const saved = settings().map((s) =>
      s.key === EXPIRY ? { ...s, value: '14' } : s.key === VISIBLE ? { ...s, value: 'true' } : s,
    );
    put.flush(ok(saved));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.settings.saved');
    expect(notices.current()?.params).toEqual({ count: 2 });
    expectList().flush(ok(saved));
    root = await renderFixture(fixture);
    expect(field(root, EXPIRY).value).toBe('14');
    expect(field(root, VISIBLE).checked).toBe(true);
    expect(saveButton(root).disabled).toBe(true);
    expect(textOf(root)).toContain('No unsaved changes');
  });

  it('forgets a change that is put back to the saved value', async () => {
    create();
    let root = await load();

    typeInto(field(root, EXPIRY), '9');
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('Unsaved changes: 1');

    typeInto(field(root, EXPIRY), '7');
    root = await renderFixture(fixture);
    expect(textOf(root)).toContain('No unsaved changes');
    expect(saveButton(root).disabled).toBe(true);
  });

  it('checks values before saving and sends nothing while one is wrong', async () => {
    create();
    let root = await load();

    typeInto(field(root, EXPIRY), '2.5');
    root = await renderFixture(fixture);
    expect(textOf(card(root, EXPIRY))).toContain('Enter a whole number.');
    expect(field(root, EXPIRY).getAttribute('aria-invalid')).toBe('true');
    expect(saveButton(root).disabled).toBe(true);
    expect(textOf(root)).toContain('Fix the highlighted settings before saving.');

    typeInto(field(root, EXPIRY), '45');
    root = await renderFixture(fixture);
    expect(textOf(card(root, EXPIRY))).toContain('Enter a number from 1 to 30.');

    typeInto(field(root, EXPIRY), '30');
    typeInto(field(root, NOTICE), 'A notice that is far too long');
    root = await renderFixture(fixture);
    expect(textOf(card(root, EXPIRY))).not.toContain('Enter');
    expect(field(root, EXPIRY).getAttribute('aria-invalid')).toBe('false');
    expect(textOf(card(root, NOTICE))).toContain('Use 20 characters or fewer.');

    submit(root);
    // http.verify() in afterEach proves nothing was sent.
  });

  it('puts the saved values back on Reset', async () => {
    create();
    let root = await load();

    typeInto(field(root, EXPIRY), 'abc');
    field(root, VISIBLE).click();
    root = await renderFixture(fixture);
    buttonNamed(root, 'Reset').click();
    root = await renderFixture(fixture);

    expect(field(root, EXPIRY).value).toBe('7');
    expect(field(root, VISIBLE).checked).toBe(false);
    expect(textOf(root)).not.toContain('Enter a whole number.');
    expect(saveButton(root).disabled).toBe(true);
  });

  it('highlights the settings the server refused', async () => {
    create();
    let root = await load();

    typeInto(field(root, EXPIRY), '12');
    typeInto(field(root, NOTICE), 'Hello');
    root = await renderFixture(fixture);
    submit(root);
    expectSave().flush(fail('SETTING_INVALID', 'One value is not allowed.', { [`values.${EXPIRY}`]: 'Must be a multiple of 7' }), {
      status: 400,
      statusText: 'Bad Request',
    });
    root = await renderFixture(fixture);

    expect(textOf(root.querySelector('[role="alert"]'))).toContain(
      "One of the values isn't allowed. Check the highlighted settings.",
    );
    const expiry = card(root, EXPIRY);
    expect(textOf(expiry)).toContain("The server didn't accept this value.");
    expect(textOf(expiry)).toContain('Must be a multiple of 7');
    expect(expiry.classList).toContain('border-danger');
    expect(field(root, EXPIRY).getAttribute('aria-invalid')).toBe('true');
    expect(field(root, NOTICE).getAttribute('aria-invalid')).toBe('false');
    expect(textOf(root)).toContain('Unsaved changes: 2');

    // Editing the refused value clears its highlight.
    typeInto(field(root, EXPIRY), '14');
    root = await renderFixture(fixture);
    expect(textOf(card(root, EXPIRY))).not.toContain("The server didn't accept this value.");
  });

  it('offers a refresh when a setting no longer exists on the server', async () => {
    create();
    let root = await load();

    typeInto(field(root, EXPIRY), '12');
    root = await renderFixture(fixture);
    submit(root);
    expectSave().flush(fail('SETTING_UNKNOWN', 'Unknown setting.'), { status: 400, statusText: 'Bad Request' });
    root = await renderFixture(fixture);

    const alert = root.querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain("One of these settings doesn't exist on the server any more.");
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    expectList().flush(ok(settings().slice(1)));
    root = await renderFixture(fixture);

    expect(root.querySelector(`li[data-setting="${EXPIRY}"]`)).toBeNull();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(textOf(root)).toContain('No unsaved changes');
  });

  it('says plainly when this server has no settings API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    root = await load();
    expect(textOf(root)).toContain(EXPIRY);
  });

  it('offers a retry when the settings fail to load', async () => {
    create();
    expectList().flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectList().flush(ok([]));
  });

  it('says so when the server has no settings', async () => {
    create();
    const root = await load([]);
    expect(textOf(root)).toContain('No settings to show');
    expect(root.querySelector('form')).toBeNull();
  });
});

describe('settingProblem', () => {
  it('checks whole numbers against one-sided limits', () => {
    const atLeast = setting('a', { type: 'NUMBER', min: 2 });
    expect(settingProblem(atLeast, '1')).toEqual({ key: 'admin.settings.errors.atLeast', params: { min: 2 } });
    expect(settingProblem(atLeast, ' 900 ')).toBeNull();
    const atMost = setting('b', { type: 'NUMBER', max: 5 });
    expect(settingProblem(atMost, '6')).toEqual({ key: 'admin.settings.errors.atMost', params: { max: 5 } });
    expect(settingProblem(atMost, '-3')).toBeNull();
    expect(settingProblem(atMost, '')).toEqual({ key: 'admin.settings.errors.whole' });
    expect(settingProblem(atMost, '1e3')).toEqual({ key: 'admin.settings.errors.whole' });
  });

  it('lets any text through when there is no length limit, and only on or off for a switch', () => {
    expect(settingProblem(setting('t', { type: 'TEXT' }), 'x'.repeat(5000))).toBeNull();
    expect(settingProblem(setting('s'), 'maybe')).toEqual({ key: 'admin.settings.errors.onOff' });
    expect(settingProblem(setting('s'), 'false')).toBeNull();
  });
});

describe('settingFieldErrors', () => {
  it('reads the refused keys, with or without the values. prefix', () => {
    const error = new ApiError(400, 'SETTING_INVALID', 'Bad', { 'values.a.b': 'Too big', c: '' }, null);
    expect(settingFieldErrors(error)).toEqual({ 'a.b': 'Too big', c: '' });
  });
});
