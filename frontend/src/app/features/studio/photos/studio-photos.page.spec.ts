import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { testMedia, testProfileForm } from '../../../../testing/studio-fixtures';
import { fail, ok, provideTestUi } from '../../../../testing/test-providers';
import { VerificationStatus } from '../../../core/api/api.models';
import { VendorMedia } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { StudioPhotosPage } from './studio-photos.page';

const MEDIA_URL = '/api/vendors/me/media';
const PROFILE_URL = '/api/vendors/me/profile';
const PENDING = fail('NOT_FOUND', 'No endpoint matches this path.');
const MB = 1024 * 1024;

function photo(name: string, type = 'image/jpeg', size = 2048): File {
  const file = new File([new Uint8Array(8)], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('StudioPhotosPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<StudioPhotosPage>;
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function load(
    photos: VendorMedia[] = [testMedia(1), testMedia(2), testMedia(3)],
    verificationStatus: VerificationStatus = 'APPROVED',
  ): Promise<HTMLElement> {
    http.expectOne(PROFILE_URL).flush(ok(testProfileForm({ verificationStatus })));
    http.expectOne(MEDIA_URL).flush(ok(photos));
    return render();
  }

  /** Picks files with the hidden file input, as the "Choose photos" button does. */
  async function choose(root: HTMLElement, files: File[]): Promise<void> {
    const input = root.querySelector<HTMLInputElement>('#ph-file')!;
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    await render();
  }

  /** Drops files on the drop zone. */
  async function drop(root: HTMLElement, files: File[]): Promise<void> {
    const zone = root.querySelector('[data-testid="drop-zone"]')!;
    const enter = new Event('dragenter', { cancelable: true });
    zone.dispatchEvent(enter);
    await render();
    expect(zone.textContent).toContain('Drop them to start uploading');
    const event = new Event('drop', { cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files, dropEffect: 'none' } });
    zone.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await render();
  }

  function uploads(): TestRequest[] {
    return http.match((r) => r.method === 'POST' && r.url === MEDIA_URL);
  }

  function queueItems(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>('[data-testid="queue"] > li'));
  }

  function cards(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>('ev-photo-card'));
  }

  function chooser(root: HTMLElement): HTMLButtonElement {
    return root.querySelector<HTMLButtonElement>('#ph-choose')!;
  }

  beforeEach(() => {
    createObjectURL = vi.fn(() => 'blob:preview');
    revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });

    TestBed.configureTestingModule({
      imports: [StudioPhotosPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudioPhotosPage);
    fixture.autoDetectChanges();
  });

  afterEach(() => {
    // Tests that never get past loading the gallery leave the business's status unanswered.
    http.match(PROFILE_URL);
    http.verify();
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('shows the gallery with the cover first, the count and the tips', async () => {
    const root = await load([testMedia(2), testMedia(1, { caption: 'Mehendi at the farmhouse' }), testMedia(3)]);

    expect(root.querySelector('h1')?.textContent).toContain('Photos');
    const list = cards(root);
    expect(list).toHaveLength(3);
    expect(list[0].textContent).toContain('Cover');
    expect(list[0].textContent).toContain('Mehendi at the farmhouse');
    expect(list[0].querySelector('img')?.getAttribute('alt')).toBe('Mehendi at the farmhouse');
    expect(list[0].querySelector('[data-card-cover]')).toBeNull();
    expect(list[1].textContent).not.toContain('Cover');
    expect(list[1].querySelector('img')?.getAttribute('alt')).toBe('Gallery photo 2');
    expect(list[1].textContent).toContain('No caption yet');
    expect(list[1].textContent).toContain('1600 × 1067');

    expect(root.textContent).toContain('3 of 24');
    expect(root.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('3');
    expect(root.textContent).toContain('21 spots left');
    expect(chooser(root).disabled).toBe(false);
    expect(root.textContent).toContain('What makes a photo work');
  });

  it('invites the first photos when the gallery is empty', async () => {
    const root = await load([]);
    expect(root.textContent).toContain('No photos yet');
    expect(root.querySelector('[data-testid="gallery"]')).toBeNull();
    expect(chooser(root).disabled).toBe(false);
  });

  it('says the gallery is full at the limit', async () => {
    const root = await load(Array.from({ length: 24 }, (_, i) => testMedia(i + 1)));
    expect(root.textContent).toContain('Your gallery is full');
    expect(chooser(root).disabled).toBe(true);
  });

  it('explains what is coming while the photo endpoints are pending, with no drop zone', async () => {
    http.expectOne(MEDIA_URL).flush(PENDING, { status: 404, statusText: 'Not Found' });
    const root = await render();

    expect(root.textContent).toContain('Photo uploads are almost here');
    expect(root.querySelector('ev-pending-feature')?.textContent).toContain('Next server update');
    expect(root.textContent).toContain('Drag in up to 24 photos, each up to 5 MB');
    expect(root.querySelector('[data-testid="drop-zone"]')).toBeNull();
    expect(root.querySelector('#ph-choose')).toBeNull();
    expect(root.textContent).toContain('What makes a photo work');
  });

  it('shows an error with a retry when the gallery fails to load', async () => {
    http.expectOne(MEDIA_URL).flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    let root = await render();

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="drop-zone"]')).toBeNull();
    Array.from(root.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Try again'))!
      .click();
    await render();
    root = await load();
    expect(cards(root)).toHaveLength(3);
  });

  it('refuses the wrong type, a file that is too big and anything over the limit, before sending', async () => {
    const root = await load(Array.from({ length: 23 }, (_, i) => testMedia(i + 1)));
    await choose(root, [
      photo('notes.pdf', 'application/pdf'),
      photo('huge.jpg', 'image/jpeg', 6 * MB),
      photo('one.webp', 'image/webp'),
      photo('two.png', 'image/png'),
    ]);

    const items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'failed', 'uploading', 'failed']);
    expect(items[0].textContent).toContain('Only JPG, PNG or WebP photos can be uploaded.');
    expect(items[1].textContent).toContain('This photo is 6 MB. Photos can be up to 5 MB.');
    expect(items[3].textContent).toContain('No room left: a gallery holds up to 24 photos.');
    expect(root.querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain(
      '1 ready to upload, 3 not accepted.',
    );
    // Only the accepted file gets a preview, and only it is sent.
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const [req] = uploads();
    expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
    expect(((req.request.body as FormData).get('file') as File).name).toBe('one.webp');

    req.flush(ok(testMedia(24, { createdAt: '2026-12-21T06:30:00Z' })));
    await render();
    expect(root.textContent).toContain('Your gallery is full');

    Array.from(root.querySelectorAll('button'))
      .find((b) => b.textContent?.includes("Clear the ones that didn't go up"))!
      .click();
    await render();
    expect(queueItems(root)).toHaveLength(0);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('uploads dropped photos one at a time with progress, then adds them and says so once', async () => {
    const root = await load();
    const notices = TestBed.inject(NoticeService);
    await drop(root, [photo('haldi.jpg'), photo('sangeet.png', 'image/png')]);

    let items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['uploading', 'queued']);
    expect(items[1].textContent).toContain('Waiting its turn');
    expect(root.textContent).toContain('Uploads (2)');

    let [first] = uploads();
    expect(((first.request.body as FormData).get('file') as File).name).toBe('haldi.jpg');
    first.event({ type: HttpEventType.UploadProgress, loaded: 512, total: 2048 });
    await render();
    const bar = queueItems(root)[0].querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(bar.getAttribute('aria-label')).toBe('Uploading haldi.jpg');

    first.flush(ok(testMedia(10, { createdAt: '2026-12-21T06:30:00Z' })));
    await render();
    expect(notices.current()).toBeNull();
    items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['uploading']);
    expect(cards(root)).toHaveLength(4);
    // The newest goes right after the cover.
    expect(cards(root)[1].querySelector('img')?.getAttribute('src')).toBe('/media/test-10.webp');

    [first] = uploads();
    expect(((first.request.body as FormData).get('file') as File).name).toBe('sangeet.png');
    first.flush(ok(testMedia(11, { createdAt: '2026-12-21T07:30:00Z' })));
    await render();

    expect(queueItems(root)).toHaveLength(0);
    expect(cards(root)).toHaveLength(5);
    expect(root.textContent).toContain('5 of 24');
    expect(notices.current()).toMatchObject({
      tone: 'success',
      key: 'studioPhotos.notices.uploadedMany',
      params: { count: 2 },
    });
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('lets a waiting photo be taken out of the queue', async () => {
    const root = await load();
    await choose(root, [photo('a.jpg'), photo('b.jpg')]);

    root.querySelector<HTMLButtonElement>('[aria-label="Don\'t upload b.jpg"]')!.click();
    await render();
    expect(queueItems(root)).toHaveLength(1);
    expect(root.querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain(
      "b.jpg won't be uploaded.",
    );
    expect(document.activeElement?.id).toBe('ph-choose');

    uploads()[0].flush(ok(testMedia(10)));
    await render();
    expect(TestBed.inject(NoticeService).current()).toMatchObject({ key: 'studioPhotos.notices.uploadedOne' });
  });

  it('marks a photo the server refused and carries on with the next one', async () => {
    const root = await load();
    await choose(root, [photo('fake.jpg'), photo('real.jpg')]);

    uploads()[0].flush(fail('UNSUPPORTED_MEDIA_TYPE', 'Not an image.'), {
      status: 415,
      statusText: 'Unsupported Media Type',
    });
    await render();
    let items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'uploading']);
    expect(items[0].textContent).toContain("This file isn't a JPG, PNG or WebP photo");
    expect(items[0].querySelector('[aria-label="Try fake.jpg again"]')).toBeNull();

    uploads()[0].flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    await render();
    items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'failed']);
    expect(TestBed.inject(NoticeService).current()).toBeNull();

    // A server hiccup can be tried again.
    items[1].querySelector<HTMLButtonElement>('[aria-label="Try real.jpg again"]')!.click();
    await render();
    expect(queueItems(root)[1].dataset['state']).toBe('uploading');
    uploads()[0].flush(ok(testMedia(10)));
    await render();
    expect(queueItems(root)).toHaveLength(1);
    expect(TestBed.inject(NoticeService).current()).toMatchObject({ key: 'studioPhotos.notices.uploadedOne' });

    queueItems(root)[0].querySelector<HTMLButtonElement>('[aria-label="Remove fake.jpg from the list"]')!.click();
    await render();
    expect(queueItems(root)).toHaveLength(0);
  });

  it('stops and reloads the gallery when the server says it is full', async () => {
    const root = await load();
    await choose(root, [photo('a.jpg'), photo('b.jpg')]);

    uploads()[0].flush(fail('MEDIA_LIMIT', 'Too many photos.'), { status: 409, statusText: 'Conflict' });
    await render();
    const items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'failed']);
    expect(items[1].textContent).toContain('You already have the most photos allowed');
    expect(uploads()).toHaveLength(0);

    http.expectOne((r) => r.method === 'GET' && r.url === MEDIA_URL).flush(ok([testMedia(1), testMedia(2)]));
    await render();
    expect(cards(root)).toHaveLength(2);
  });

  it('stops the queue when the server has no room left for photos', async () => {
    const root = await load();
    await choose(root, [photo('a.jpg'), photo('b.jpg')]);

    uploads()[0].flush(fail('MEDIA_STORAGE_FULL', 'Storage full.'), { status: 409, statusText: 'Conflict' });
    await render();
    const items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'failed']);
    expect(items[1].textContent).toContain('Photo storage on this server is full');
    expect(root.querySelector('[aria-label="Try b.jpg again"]')).toBeNull();
    expect(uploads()).toHaveLength(0);
    http.expectOne((r) => r.method === 'GET' && r.url === MEDIA_URL).flush(ok([testMedia(1), testMedia(2)]));
    await render();
  });

  it('lets a business waiting for approval add 3 photos and says why', async () => {
    const root = await load([testMedia(1)], 'PENDING');

    expect(root.querySelector('[data-testid="waiting-limit"]')?.textContent).toContain(
      "Until an admin approves your business, you can add up to 3 photos. Once it's approved you can have up to 24.",
    );
    expect(root.textContent).toContain('1 of 3');
    expect(root.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('3');
    expect(root.textContent).toContain('2 spots left');

    await choose(root, [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);
    const items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['uploading', 'queued', 'failed']);
    expect(items[2].textContent).toContain(
      'No room left: until an admin approves your business, you can add up to 3 photos.',
    );

    uploads()[0].flush(ok(testMedia(10)));
    await render();
    uploads()[0].flush(ok(testMedia(11)));
    await render();
    expect(root.textContent).toContain('Your gallery is full');
    expect(root.textContent).toContain(
      "That's the most photos you can have (3) until an admin approves your business. After that you can add up to 24.",
    );
    expect(chooser(root).disabled).toBe(true);
  });

  it('stops the queue and checks the business again when the server says it is still waiting', async () => {
    const root = await load();
    await choose(root, [photo('a.jpg'), photo('b.jpg')]);

    uploads()[0].flush(fail('MEDIA_LIMIT_UNTIL_APPROVED', 'Waiting for approval.'), {
      status: 409,
      statusText: 'Conflict',
    });
    await render();
    const items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'failed']);
    expect(items[1].textContent).toContain('Until an admin approves your business, you can add up to 3 photos.');
    expect(root.querySelector('[aria-label="Try b.jpg again"]')).toBeNull();
    expect(uploads()).toHaveLength(0);

    http.expectOne((r) => r.method === 'GET' && r.url === MEDIA_URL).flush(ok([testMedia(1), testMedia(2), testMedia(3)]));
    http.expectOne(PROFILE_URL).flush(ok(testProfileForm({ verificationStatus: 'PENDING' })));
    await render();
    expect(root.textContent).toContain('3 of 3');
    expect(root.querySelector('[data-testid="waiting-limit"]')).not.toBeNull();
  });

  it('keeps the gallery but takes no new photos while the business is suspended', async () => {
    const root = await load(undefined, 'SUSPENDED');

    expect(root.querySelector('[data-testid="adding-stopped"]')?.textContent).toContain(
      "Your business is suspended, so you can't add photos until an admin reinstates it.",
    );
    expect(root.textContent).toContain('Adding photos is paused');
    expect(root.textContent).toContain('0 spots left');
    expect(chooser(root).disabled).toBe(true);
    expect(root.querySelector<HTMLInputElement>('#ph-file')!.disabled).toBe(true);
    expect(cards(root)).toHaveLength(3);

    // A photo dropped anyway is not queued or sent.
    const event = new Event('drop', { cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [photo('a.jpg')], dropEffect: 'none' } });
    root.querySelector('[data-testid="drop-zone"]')!.dispatchEvent(event);
    await render();
    expect(uploads()).toHaveLength(0);
    expect(queueItems(root)).toHaveLength(0);
  });

  it('says why a rejected business can add no photos', async () => {
    const root = await load(undefined, 'REJECTED');
    expect(root.querySelector('[data-testid="adding-stopped"]')?.textContent).toContain(
      "Your business wasn't approved, so you can't add photos for now.",
    );
    expect(chooser(root).disabled).toBe(true);
  });

  it('refuses a photo with too many pixels without a retry and goes on with the next', async () => {
    const root = await load();
    await choose(root, [photo('huge.jpg'), photo('b.jpg')]);

    uploads()[0].flush(fail('IMAGE_TOO_LARGE', 'Too many pixels.'), { status: 400, statusText: 'Bad Request' });
    await render();
    const first = queueItems(root)[0];
    expect(first.dataset['state']).toBe('failed');
    expect(first.textContent).toContain('That photo has too many pixels');
    expect(root.querySelector('[aria-label="Try huge.jpg again"]')).toBeNull();
    expect(uploads()).toHaveLength(1);
  });

  it('says nothing was uploaded while the upload endpoint is pending', async () => {
    const root = await load();
    await choose(root, [photo('a.jpg'), photo('b.jpg')]);

    uploads()[0].flush(PENDING, { status: 404, statusText: 'Not Found' });
    await render();

    const items = queueItems(root);
    expect(items.map((li) => li.dataset['state'])).toEqual(['failed', 'failed']);
    expect(items[1].textContent).toContain('Not uploaded: uploads open with the next server update.');
    expect(root.querySelector('#ph-upload-pending')?.textContent).toContain('nothing here is saved');
    expect(document.activeElement?.id).toBe('ph-upload-pending');
    expect(chooser(root).disabled).toBe(true);
    expect(uploads()).toHaveLength(0);
    expect(cards(root)).toHaveLength(3);
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it('saves a caption and only then shows it', async () => {
    const root = await load();
    const card = cards(root)[1];
    card.querySelector<HTMLButtonElement>('[data-card-edit]')!.click();
    await render();

    const input = card.querySelector<HTMLInputElement>('#ph-3-caption')!;
    expect(document.activeElement).toBe(input);
    expect(card.querySelector('label[for="ph-3-caption"]')?.textContent).toContain('Caption');
    input.value = '  Baraat at the Taj  ';
    input.dispatchEvent(new Event('input'));
    await render();
    expect(card.textContent).toContain('21 / 140');
    card.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await render();

    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === `${MEDIA_URL}/3`);
    expect(req.request.body).toEqual({ caption: 'Baraat at the Taj' });
    expect(TestBed.inject(NoticeService).current()).toBeNull();
    req.flush(ok(testMedia(3, { caption: 'Baraat at the Taj' })));
    await render();

    expect(card.querySelector('form')).toBeNull();
    expect(card.textContent).toContain('Baraat at the Taj');
    expect(card.querySelector('img')?.getAttribute('alt')).toBe('Baraat at the Taj');
    expect(TestBed.inject(NoticeService).current()).toMatchObject({ key: 'studioPhotos.notices.captionSaved' });
    expect(document.activeElement).toBe(card.querySelector('[data-card-edit]'));
  });

  it('closes the caption editor with Escape without saving', async () => {
    const root = await load();
    const card = cards(root)[1];
    card.querySelector<HTMLButtonElement>('[data-card-edit]')!.click();
    await render();
    const input = card.querySelector<HTMLInputElement>('#ph-3-caption')!;
    input.value = 'Not this';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await render();

    expect(card.querySelector('form')).toBeNull();
    expect(card.textContent).toContain('No caption yet');
  });

  it('keeps the caption and says so while the caption endpoint is pending', async () => {
    const root = await load();
    const card = cards(root)[1];
    card.querySelector<HTMLButtonElement>('[data-card-edit]')!.click();
    await render();
    const input = card.querySelector<HTMLInputElement>('#ph-3-caption')!;
    input.value = 'Mine';
    input.dispatchEvent(new Event('input'));
    card.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await render();
    http.expectOne(`${MEDIA_URL}/3`).flush(PENDING, { status: 404, statusText: 'Not Found' });
    await render();

    expect(card.querySelector('[role="status"]')?.textContent).toContain('nothing here is saved');
    expect(card.querySelector('[role="alert"]')).toBeNull();
    expect(card.querySelector('form')).not.toBeNull();
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it('makes another photo the cover with the order the server sends back', async () => {
    const root = await load();
    const card = cards(root)[2];
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/media/test-2.webp');
    card.querySelector<HTMLButtonElement>('[data-card-cover]')!.click();
    await render();

    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${MEDIA_URL}/2/cover`);
    req.flush(ok([testMedia(2, { cover: true }), testMedia(1, { cover: false }), testMedia(3)]));
    await render();

    const list = cards(root);
    expect(list[0].querySelector('img')?.getAttribute('src')).toBe('/media/test-2.webp');
    expect(list[0].textContent).toContain('Cover');
    expect(list.filter((c) => c.textContent?.includes('Cover'))).toHaveLength(1);
    expect(TestBed.inject(NoticeService).current()).toMatchObject({ key: 'studioPhotos.notices.coverSaved' });
  });

  it('shows the server error on the card when making the cover fails', async () => {
    const root = await load();
    const card = cards(root)[1];
    card.querySelector<HTMLButtonElement>('[data-card-cover]')!.click();
    await render();
    http
      .expectOne(`${MEDIA_URL}/3/cover`)
      .flush(fail('NOT_FOUND', 'Photo not found.'), { status: 404, statusText: 'Not Found' });
    await render();

    expect(card.querySelector('[role="alert"]')).not.toBeNull();
    expect(cards(root)[0].textContent).toContain('Cover');
    expect(TestBed.inject(NoticeService).current()).toBeNull();
  });

  it('asks before deleting, and keeping the photo changes nothing', async () => {
    const root = await load();
    const card = cards(root)[1];
    card.querySelector<HTMLButtonElement>('[aria-label="Delete photo 2"]')!.click();
    await render();

    expect(card.textContent).toContain('Delete photo 2?');
    expect(card.textContent).toContain("This can't be undone.");
    expect(document.activeElement).toBe(card.querySelector('[data-card-keep]'));
    card.querySelector<HTMLButtonElement>('[data-card-keep]')!.click();
    await render();

    expect(card.textContent).not.toContain('Delete photo 2?');
    expect(document.activeElement).toBe(card.querySelector('[data-card-delete]'));
    http.expectNone((r) => r.method === 'DELETE');
  });

  it('deletes a photo once confirmed and the server agrees', async () => {
    const root = await load();
    const card = cards(root)[1];
    card.querySelector<HTMLButtonElement>('[data-card-delete]')!.click();
    await render();
    card.querySelector<HTMLButtonElement>('[data-card-yes]')!.click();
    await render();

    const req = http.expectOne((r) => r.method === 'DELETE' && r.url === `${MEDIA_URL}/3`);
    expect(cards(root)).toHaveLength(3);
    req.flush(ok(null));
    await render();

    expect(cards(root)).toHaveLength(2);
    expect(root.textContent).toContain('2 of 24');
    expect(TestBed.inject(NoticeService).current()).toMatchObject({ key: 'studioPhotos.notices.deleted' });
    expect(document.activeElement?.id).toBe('ph-gallery-title');
  });

  it('reloads the gallery after deleting the cover, so the new cover shows', async () => {
    const root = await load();
    const card = cards(root)[0];
    card.querySelector<HTMLButtonElement>('[data-card-delete]')!.click();
    await render();
    expect(card.textContent).toContain('This is your cover.');
    card.querySelector<HTMLButtonElement>('[data-card-yes]')!.click();
    await render();
    http.expectOne(`${MEDIA_URL}/1`).flush(ok(null));
    await render();

    http.expectOne((r) => r.method === 'GET' && r.url === MEDIA_URL).flush(ok([testMedia(3, { cover: true }), testMedia(2)]));
    await render();
    const list = cards(root);
    expect(list).toHaveLength(2);
    expect(list[0].textContent).toContain('Cover');
    expect(list[0].querySelector('img')?.getAttribute('src')).toBe('/media/test-3.webp');
  });
});
