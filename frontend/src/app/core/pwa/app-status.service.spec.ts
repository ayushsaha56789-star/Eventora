import { TestBed } from '@angular/core/testing';
import { SwUpdate, UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { NoticeService } from '../notice/notice.service';
import { AppStatusService, RELOAD_PAGE, UPDATE_CHECK_GAP_MS } from './app-status.service';

/** A stand-in for Angular's `SwUpdate`, with events the test can send. */
function fakeUpdates(isEnabled = true) {
  return {
    isEnabled,
    versionUpdates: new Subject<VersionEvent>(),
    unrecoverable: new Subject<UnrecoverableStateEvent>(),
    checkForUpdate: vi.fn(() => Promise.resolve(false)),
  };
}

const versionReady: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'old' },
  latestVersion: { hash: 'new' },
};

describe('AppStatusService', () => {
  const win = document.defaultView!;
  let reload: ReturnType<typeof vi.fn>;

  function setup(updates: ReturnType<typeof fakeUpdates> | null) {
    reload = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: RELOAD_PAGE, useValue: reload },
        ...(updates ? [{ provide: SwUpdate, useValue: updates }] : []),
      ],
    });
    return TestBed.inject(AppStatusService);
  }

  function setVisibility(state: DocumentVisibilityState): void {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  afterEach(() => {
    delete (document as { visibilityState?: unknown }).visibilityState;
    delete (win.navigator as { onLine?: unknown }).onLine;
    vi.useRealTimers();
  });

  it('starts from the browser’s own online state', () => {
    Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => false });
    expect(setup(null).online()).toBe(false);
  });

  it('follows going offline and back, and says once that the connection is back', () => {
    const status = setup(null);
    const notices = TestBed.inject(NoticeService);
    expect(status.online()).toBe(true);

    win.dispatchEvent(new Event('offline'));
    expect(status.online()).toBe(false);
    expect(notices.current()).toBeNull();

    win.dispatchEvent(new Event('online'));
    expect(status.online()).toBe(true);
    expect(notices.current()?.key).toBe('pwa.backOnline');

    notices.dismiss();
    win.dispatchEvent(new Event('online'));
    expect(notices.current()).toBeNull();
  });

  it('never offers an update without a service worker (development and tests)', () => {
    const status = setup(null);
    expect(status.updateReady()).toBe(false);
    expect(status.broken()).toBe(false);
  });

  it('ignores update events when the service worker is turned off', () => {
    const updates = fakeUpdates(false);
    const status = setup(updates);
    updates.versionUpdates.next(versionReady);
    expect(status.updateReady()).toBe(false);
    expect(updates.versionUpdates.observed).toBe(false);
  });

  it('offers the update only once the new version is downloaded, and "Later" hides it', () => {
    const updates = fakeUpdates();
    const status = setup(updates);

    updates.versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'new' } });
    expect(status.updateReady()).toBe(false);
    updates.versionUpdates.next({ type: 'VERSION_INSTALLATION_FAILED', version: { hash: 'new' }, error: 'disk full' });
    expect(status.updateReady()).toBe(false);

    updates.versionUpdates.next(versionReady);
    expect(status.updateReady()).toBe(true);

    status.dismissUpdate();
    expect(status.updateReady()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('marks a broken cached copy and reloads on request', () => {
    const updates = fakeUpdates();
    const status = setup(updates);
    updates.unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'files missing' });
    expect(status.broken()).toBe(true);

    status.reload();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('checks for a newer version when the tab comes back, at most every 15 minutes and only online', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
    const updates = fakeUpdates();
    setup(updates);

    setVisibility('visible');
    expect(updates.checkForUpdate).not.toHaveBeenCalled();

    vi.setSystemTime(Date.now() + UPDATE_CHECK_GAP_MS);
    setVisibility('hidden');
    expect(updates.checkForUpdate).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + UPDATE_CHECK_GAP_MS);
    win.dispatchEvent(new Event('offline'));
    setVisibility('visible');
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);
    win.dispatchEvent(new Event('online'));
  });

  it('stops listening when the app is torn down', () => {
    const updates = fakeUpdates();
    const status = setup(updates);
    TestBed.resetTestingModule();

    win.dispatchEvent(new Event('offline'));
    expect(status.online()).toBe(true);
    expect(updates.versionUpdates.observed).toBe(false);
    expect(updates.unrecoverable.observed).toBe(false);
  });
});
