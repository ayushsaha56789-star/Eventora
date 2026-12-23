import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { fail, ok, provideTestUi } from '../../../testing/test-providers';
import { AdminEventCategory, AdminVendorCategory } from '../../core/api/admin.models';
import { NoticeService } from '../../core/notice/notice.service';
import { suggestCategoryCode } from './admin-categories-form';
import { AdminCategoriesPage } from './admin-categories.page';
import { buttonNamed, eventCategory, hasButton, renderFixture, seedAdminSession, textOf, typeInto, vendorCategory } from './admin-testing';

describe('AdminCategoriesPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminCategoriesPage>;

  function create(kind?: string): void {
    fixture = TestBed.createComponent(AdminCategoriesPage);
    if (kind !== undefined) {
      fixture.componentRef.setInput('kind', kind);
    }
    fixture.detectChanges();
  }

  function expectList(kind: 'events' | 'vendors' = 'events'): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === `/api/admin/categories/${kind}`);
  }

  async function load(items: (AdminEventCategory | AdminVendorCategory)[], kind: 'events' | 'vendors' = 'events'): Promise<HTMLElement> {
    expectList(kind).flush(ok(items));
    return renderFixture(fixture);
  }

  /** The list item for a category, found by the name in its first span. */
  function row(root: HTMLElement, name: string): HTMLElement {
    const li = Array.from(root.querySelectorAll('li')).find((el) => textOf(el.querySelector('span:not([aria-hidden])')) === name);
    if (!li) {
      throw new Error(`No row for ${name}`);
    }
    return li as HTMLElement;
  }

  function form(root: HTMLElement): HTMLFormElement {
    const f = root.querySelector('form');
    if (!f) {
      throw new Error('No form open');
    }
    return f;
  }

  function field(root: HTMLElement, label: string): HTMLInputElement {
    const l = Array.from(form(root).querySelectorAll('label')).find((el) => textOf(el).startsWith(label));
    const id = l?.getAttribute('for');
    const el = id ? (form(root).querySelector(`#${id}`) as HTMLInputElement | null) : null;
    if (!el) {
      throw new Error(`No field labelled ${label}`);
    }
    return el;
  }

  function checkbox(root: HTMLElement, label: string): HTMLInputElement {
    const l = Array.from(form(root).querySelectorAll('label')).find((el) => textOf(el).startsWith(label));
    return l!.querySelector('input[type="checkbox"]') as HTMLInputElement;
  }

  function pickIcon(root: HTMLElement, name: string): void {
    (form(root).querySelector(`input[type="radio"][aria-label="${name}"]`) as HTMLInputElement).click();
  }

  function lastButton(root: Element, label: string): HTMLButtonElement {
    const buttons = Array.from(root.querySelectorAll('button')).filter((b) => textOf(b) === label);
    return buttons[buttons.length - 1] as HTMLButtonElement;
  }

  beforeEach(() => {
    seedAdminSession();
    TestBed.configureTestingModule({
      imports: [AdminCategoriesPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('opens on event types and lists them in order with their details', async () => {
    create();
    const root = await load([
      eventCategory(2, { name: 'Wedding', groupCode: 'WEDDING', sortOrder: 20, usage: 4, trending: true, description: 'Every ceremony' }),
      eventCategory(1, { name: 'Birthday', sortOrder: 10, active: false }),
      eventCategory(3, { name: 'Anniversary', sortOrder: 20 }),
    ]);

    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Event types');
    expect(textOf(root)).toContain('3 categories');
    const names = Array.from(root.querySelectorAll('li'))
      .map((li) => textOf(li.querySelector('span:not([aria-hidden])')))
      .filter((name) => name !== '');
    expect(names).toEqual(['Birthday', 'Anniversary', 'Wedding']);

    const wedding = row(root, 'Wedding');
    expect(textOf(wedding)).toContain('On');
    expect(textOf(wedding)).toContain('Trending');
    expect(textOf(wedding)).toContain('Code event-2');
    expect(textOf(wedding)).toContain('Wedding');
    expect(textOf(wedding)).toContain('Order 20');
    expect(textOf(wedding)).toContain('Used by 4 events');
    expect(textOf(wedding)).toContain('Every ceremony');
    expect(textOf(wedding)).toContain("In use, so it can't be deleted. Switch it off instead.");
    expect(hasButton(wedding, 'Edit')).toBe(true);
    expect(hasButton(wedding, 'Delete')).toBe(false);

    const birthday = row(root, 'Birthday');
    expect(textOf(birthday)).toContain('Off');
    expect(textOf(birthday)).toContain('Personal');
    expect(textOf(birthday)).not.toContain('Trending');
    expect(textOf(birthday)).toContain('Used by 0 events');
    expect(hasButton(birthday, 'Delete')).toBe(true);
    expect(textOf(birthday)).not.toContain('In use');
  });

  it('shows vendor services on the vendors tab, and falls back to event types for an unknown tab', async () => {
    create('vendors');
    let root = await load([vendorCategory(1, { usage: 3 })], 'vendors');
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Vendor services');
    const service = row(root, 'Service 1');
    expect(textOf(service)).toContain('Offered by 3 vendors');
    expect(textOf(service)).toContain('Code service-1');
    expect(textOf(service)).not.toContain('Personal');
    expect(hasButton(root, 'Add vendor service')).toBe(true);

    fixture.componentRef.setInput('kind', 'nope');
    fixture.detectChanges();
    root = await load([eventCategory(1)]);
    expect(textOf(root.querySelector('[aria-current="page"]'))).toBe('Event types');
    expect(hasButton(root, 'Add event type')).toBe(true);
  });

  it('words a count of one in the singular and two in the plural', async () => {
    create();
    let root = await load([eventCategory(1, { usage: 1 })]);
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('1 category');
    expect(textOf(row(root, 'Event type 1'))).toContain('Used by 1 event');
    expect(textOf(row(root, 'Event type 1'))).not.toContain('1 events');

    fixture.componentRef.setInput('kind', 'vendors');
    fixture.detectChanges();
    root = await load([vendorCategory(1, { usage: 1 }), vendorCategory(2, { usage: 2 })], 'vendors');
    expect(textOf(root.querySelector('p[aria-live]'))).toBe('2 categories');
    expect(textOf(row(root, 'Service 1'))).toContain('Offered by 1 vendor');
    expect(textOf(row(root, 'Service 1'))).not.toContain('1 vendors');
    expect(textOf(row(root, 'Service 2'))).toContain('Offered by 2 vendors');
  });

  it('uses the Hindi singular for a service one vendor offers', async () => {
    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
    create('vendors');
    const root = await load([vendorCategory(1, { usage: 1 }), vendorCategory(2, { usage: 2 })], 'vendors');
    expect(textOf(row(root, 'Service 1'))).toContain('1 वेंडर देता है');
    expect(textOf(row(root, 'Service 2'))).toContain('2 वेंडर देते हैं');
  });

  it('says plainly when this server has no admin category API yet', async () => {
    create();
    expectList().flush(fail('NOT_FOUND', 'No endpoint matches this path.'), { status: 404, statusText: 'Not Found' });
    let root = await renderFixture(fixture);

    expect(textOf(root)).toContain("This admin tool isn't available on this server yet");
    expect(hasButton(root, 'Add event type')).toBe(false);
    buttonNamed(root, 'Check again').click();
    fixture.detectChanges();
    root = await load([eventCategory(1)]);
    expect(textOf(root)).toContain('Event type 1');
  });

  it('offers a retry when the list fails to load', async () => {
    create('vendors');
    expectList('vendors').flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    const root = await renderFixture(fixture);

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(textOf(root)).not.toContain("isn't available on this server");
    buttonNamed(root, 'Try again').click();
    fixture.detectChanges();
    expectList('vendors').flush(ok([]));
  });

  it('shows an empty state for each tab', async () => {
    create();
    let root = await load([]);
    expect(textOf(root)).toContain('No event types yet');
    expect(textOf(root)).toContain('Add the first one with the button above.');

    fixture.componentRef.setInput('kind', 'vendors');
    fixture.detectChanges();
    root = await load([], 'vendors');
    expect(textOf(root)).toContain('No vendor services yet');
  });

  it('adds an event type, suggesting the code from the name', async () => {
    create();
    let root = await load([eventCategory(1), eventCategory(2)]);
    const notices = TestBed.inject(NoticeService);

    buttonNamed(root, 'Add event type').click();
    root = await renderFixture(fixture);
    expect(textOf(form(root))).toContain('New event type');
    expect(field(root, 'Order in lists').value).toBe('30');

    typeInto(field(root, 'Name'), 'Baby Shower');
    root = await renderFixture(fixture);
    expect(field(root, 'Code').value).toBe('baby-shower');
    expect(field(root, 'Code').disabled).toBe(false);
    pickIcon(root, 'baby');
    typeInto(field(root, 'Group') as unknown as HTMLSelectElement, 'TRADITIONAL');
    checkbox(root, 'Show as trending').click();
    typeInto(field(root, 'Description') as unknown as HTMLTextAreaElement, '  Celebrating the baby to come  ');
    buttonNamed(form(root), 'Add category').click();

    const post = http.expectOne((r) => r.method === 'POST' && r.url === '/api/admin/categories/events');
    expect(post.request.body).toEqual({
      code: 'baby-shower',
      name: 'Baby Shower',
      description: 'Celebrating the baby to come',
      icon: 'baby',
      sortOrder: 30,
      active: true,
      groupCode: 'TRADITIONAL',
      trending: true,
    });
    post.flush(ok(eventCategory(9, { code: 'baby-shower', name: 'Baby Shower' })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.categories.created');
    expect(notices.current()?.params).toEqual({ name: 'Baby Shower' });
    root = await load([eventCategory(1), eventCategory(2), eventCategory(9, { name: 'Baby Shower' })]);
    expect(root.querySelector('form')).toBeNull();
    expect(textOf(root)).toContain('Baby Shower');
  });

  it('keeps a hand-typed code and checks every field before sending', async () => {
    create();
    let root = await load([]);

    buttonNamed(root, 'Add event type').click();
    root = await renderFixture(fixture);
    expect(field(root, 'Order in lists').value).toBe('10');
    buttonNamed(form(root), 'Add category').click();
    root = await renderFixture(fixture);
    expect(textOf(form(root))).toContain('Enter a name.');
    expect(textOf(form(root))).toContain('Enter a code.');
    expect(textOf(form(root))).toContain('Choose an icon.');

    typeInto(field(root, 'Code'), 'Bad Code');
    typeInto(field(root, 'Name'), 'Mehendi');
    typeInto(field(root, 'Order in lists'), '1000');
    pickIcon(root, 'flower');
    root = await renderFixture(fixture);
    expect(field(root, 'Code').value).toBe('Bad Code');
    buttonNamed(form(root), 'Add category').click();
    root = await renderFixture(fixture);
    expect(textOf(form(root))).toContain('Use 2 to 40 lower-case letters, numbers and single hyphens, like baby-shower.');
    expect(textOf(form(root))).toContain('Enter a number from 0 to 999.');
    expect(textOf(form(root))).not.toContain('Enter a name.');

    typeInto(field(root, 'Code'), 'x');
    typeInto(field(root, 'Order in lists'), '2.5');
    root = await renderFixture(fixture);
    expect(textOf(form(root))).toContain('Use 2 to 40 lower-case letters');
    expect(textOf(form(root))).toContain('Enter a number from 0 to 999.');
    // Nothing was sent: http.verify() in afterEach checks that.
  });

  it('shows a taken code next to the code field', async () => {
    create('vendors');
    let root = await load([], 'vendors');

    buttonNamed(root, 'Add vendor service').click();
    root = await renderFixture(fixture);
    expect(form(root).querySelector('select')).toBeNull();
    expect(textOf(form(root))).not.toContain('Show as trending');
    typeInto(field(root, 'Name'), 'Photography');
    pickIcon(root, 'camera');
    buttonNamed(form(root), 'Add category').click();

    const post = http.expectOne('/api/admin/categories/vendors');
    expect(post.request.body).toEqual({
      code: 'photography',
      name: 'Photography',
      description: null,
      icon: 'camera',
      sortOrder: 10,
      active: true,
    });
    post.flush(fail('CATEGORY_CODE_TAKEN', 'Code taken.'), { status: 409, statusText: 'Conflict' });
    root = await renderFixture(fixture);

    const code = field(root, 'Code');
    expect(code.getAttribute('aria-invalid')).toBe('true');
    const errorId = code.getAttribute('aria-describedby')!.split(' ').find((id) => id.endsWith('-code-error'))!;
    expect(textOf(root.querySelector(`#${errorId}`))).toBe('Another category already uses this code.');
    expect(form(root).querySelector('[role="alert"]')).toBeNull();

    typeInto(code, 'photo-studio');
    buttonNamed(form(root), 'Add category').click();
    http.expectOne('/api/admin/categories/vendors').flush(ok(vendorCategory(5, { name: 'Photography', code: 'photo-studio' })));
    fixture.detectChanges();
    await load([vendorCategory(5, { name: 'Photography', code: 'photo-studio' })], 'vendors');
  });

  it('edits a category without changing its code', async () => {
    create('vendors');
    let root = await load([vendorCategory(2, { icon: 'star', description: 'Old words' })], 'vendors');
    const notices = TestBed.inject(NoticeService);

    buttonNamed(row(root, 'Service 2'), 'Edit').click();
    root = await renderFixture(fixture);
    expect(textOf(form(root))).toContain('Edit Service 2');
    const code = field(root, 'Code');
    expect(code.value).toBe('service-2');
    expect(code.disabled).toBe(true);
    expect(textOf(form(root))).toContain("The code can't be changed after the category is created.");
    const radios = Array.from(form(root).querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    expect(radios[0].getAttribute('aria-label')).toBe('star');
    expect(radios[0].checked).toBe(true);

    typeInto(field(root, 'Name'), 'Wedding photography');
    root = await renderFixture(fixture);
    expect(field(root, 'Code').value).toBe('service-2');
    checkbox(root, 'Switched on').click();
    buttonNamed(form(root), 'Save changes').click();

    const put = http.expectOne((r) => r.method === 'PUT' && r.url === '/api/admin/categories/vendors/2');
    expect(put.request.body).toEqual({
      code: 'service-2',
      name: 'Wedding photography',
      description: 'Old words',
      icon: 'star',
      sortOrder: 20,
      active: false,
    });
    put.flush(ok(vendorCategory(2, { name: 'Wedding photography', active: false })));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.categories.updated');
    expect(notices.current()?.params).toEqual({ name: 'Wedding photography' });
    root = await load([vendorCategory(2, { name: 'Wedding photography', active: false })], 'vendors');
    expect(textOf(row(root, 'Wedding photography'))).toContain('Off');
  });

  it('sends an event type edit with its group and trending flag, and offers a refresh when it is gone', async () => {
    create();
    let root = await load([eventCategory(4, { groupCode: 'CORPORATE', trending: true })]);

    buttonNamed(row(root, 'Event type 4'), 'Edit').click();
    root = await renderFixture(fixture);
    expect((field(root, 'Group') as unknown as HTMLSelectElement).value).toBe('CORPORATE');
    expect(checkbox(root, 'Show as trending').checked).toBe(true);
    buttonNamed(form(root), 'Save changes').click();

    const put = http.expectOne('/api/admin/categories/events/4');
    expect(put.request.body).toEqual({
      code: 'event-4',
      name: 'Event type 4',
      description: null,
      icon: 'cake',
      sortOrder: 40,
      active: true,
      groupCode: 'CORPORATE',
      trending: true,
    });
    put.flush(fail('NOT_FOUND', 'No category with id 4.'), { status: 404, statusText: 'Not Found' });
    root = await renderFixture(fixture);

    const alert = form(root).querySelector('[role="alert"]') as HTMLElement;
    expect(textOf(alert)).toContain("That didn't work: the item no longer exists");
    buttonNamed(alert, 'Refresh').click();
    fixture.detectChanges();
    root = await load([]);
    expect(root.querySelector('form')).toBeNull();
  });

  it('deletes an unused category after confirming, then reloads', async () => {
    create();
    let root = await load([eventCategory(1), eventCategory(2, { usage: 1 })]);
    const notices = TestBed.inject(NoticeService);

    buttonNamed(row(root, 'Event type 1'), 'Delete').click();
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'Event type 1'))).toContain("Delete Event type 1? This can't be undone.");
    lastButton(row(root, 'Event type 1'), 'Delete').click();

    const del = http.expectOne('/api/admin/categories/events/1');
    expect(del.request.method).toBe('DELETE');
    del.flush(ok(null));
    fixture.detectChanges();

    expect(notices.current()?.key).toBe('admin.categories.deleted');
    expect(notices.current()?.params).toEqual({ name: 'Event type 1' });
    root = await load([eventCategory(2, { usage: 1 })]);
    expect(textOf(root)).not.toContain('Event type 1');
  });

  it('cancels a delete without sending anything', async () => {
    create();
    let root = await load([eventCategory(1)]);

    buttonNamed(row(root, 'Event type 1'), 'Delete').click();
    root = await renderFixture(fixture);
    buttonNamed(row(root, 'Event type 1'), 'Go back').click();
    root = await renderFixture(fixture);
    expect(textOf(row(root, 'Event type 1'))).not.toContain("This can't be undone.");
  });

  it('explains when a category became used before the delete, and shows its new usage', async () => {
    create('vendors');
    let root = await load([vendorCategory(3)], 'vendors');

    buttonNamed(row(root, 'Service 3'), 'Delete').click();
    root = await renderFixture(fixture);
    lastButton(row(root, 'Service 3'), 'Delete').click();
    http
      .expectOne('/api/admin/categories/vendors/3')
      .flush(fail('CATEGORY_IN_USE', 'In use.'), { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    root = await load([vendorCategory(3, { usage: 2 })], 'vendors');

    const service = row(root, 'Service 3');
    expect(textOf(service.querySelector('[role="alert"]'))).toContain("This category is in use, so it can't be deleted. Switch it off instead.");
    expect(textOf(service)).toContain('Offered by 2 vendors');
    expect(hasButton(service, 'Delete')).toBe(false);
    expect(textOf(service)).not.toContain("This can't be undone.");
  });

  it('suggests codes the server accepts', () => {
    expect(suggestCategoryCode('Baby Shower!')).toBe('baby-shower');
    expect(suggestCategoryCode('  Café -- Night  ')).toBe('cafe-night');
    expect(suggestCategoryCode('मेहंदी')).toBe('');
    expect(suggestCategoryCode('a'.repeat(39) + ' b')).toBe('a'.repeat(39));
  });
});
