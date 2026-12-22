import { TestBed } from '@angular/core/testing';
import { SwUpdate, UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { AppStatus } from './app-status';
import { RELOAD_PAGE } from './app-status.service';

describe('AppStatus', () => {
  const win = document.defaultView!;
  let versionUpdates: Subject<VersionEvent>;
  let unrecoverable: Subject<UnrecoverableStateEvent>;
  let reload: ReturnType<typeof vi.fn>;

  function render() {
    versionUpdates = new Subject();
    unrecoverable = new Subject();
    reload = vi.fn();
    TestBed.configureTestingModule({
      imports: [AppStatus],
      providers: [
        provideTestUi(),
        { provide: RELOAD_PAGE, useValue: reload },
        {
          provide: SwUpdate,
          useValue: { isEnabled: true, versionUpdates, unrecoverable, checkForUpdate: () => Promise.resolve(false) },
        },
      ],
    });
    const fixture = TestBed.createComponent(AppStatus);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const update = () => {
      fixture.detectChanges();
      return el;
    };
    return { el, update };
  }

  /** The banner's paragraphs and buttons, one space apart; null when the banner isn't shown. */
  const text = (el: HTMLElement, id: string) => {
    const banner = el.querySelector(`[data-testid="${id}"]`);
    return banner
      ? [...banner.querySelectorAll('p, button')].map((n) => n.textContent?.trim()).join(' ')
      : null;
  };
  const button = (el: HTMLElement, id: string, label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>(`[data-testid="${id}"] button`)].find(
      (b) => b.textContent?.trim() === label,
    );

  it('shows nothing while online and up to date, but keeps the live region in the page', () => {
    const { el } = render();
    expect(el.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite');
    expect(el.querySelector('[data-testid]')).toBeNull();
  });

  it('says plainly what doesn’t work offline, and goes away when the connection is back', () => {
    const { el, update } = render();
    win.dispatchEvent(new Event('offline'));
    expect(text(update(), 'app-offline')).toBe(
      "You're offline Eventora can't load or save your data until you're back online.",
    );

    win.dispatchEvent(new Event('online'));
    expect(text(update(), 'app-offline')).toBeNull();
    expect(el.querySelector('[data-testid]')).toBeNull();
  });

  it('offers a downloaded update with Reload and Later', () => {
    const { el, update } = render();
    versionUpdates.next({ type: 'VERSION_READY', currentVersion: { hash: 'a' }, latestVersion: { hash: 'b' } });
    expect(text(update(), 'app-update')).toContain('A new version of Eventora is ready');
    expect(text(el, 'app-update')).toContain("Save anything you're typing first.");

    button(el, 'app-update', 'Reload')!.click();
    expect(reload).toHaveBeenCalledTimes(1);

    button(el, 'app-update', 'Later')!.click();
    expect(text(update(), 'app-update')).toBeNull();
  });

  it('puts a broken copy ahead of the update offer, with only Reload', () => {
    const { el, update } = render();
    versionUpdates.next({ type: 'VERSION_READY', currentVersion: { hash: 'a' }, latestVersion: { hash: 'b' } });
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'files missing' });
    update();
    expect(text(el, 'app-update')).toBeNull();
    expect(text(el, 'app-broken')).toContain('Eventora needs to reload');
    expect(el.querySelectorAll('[data-testid="app-broken"] button')).toHaveLength(1);

    button(el, 'app-broken', 'Reload')!.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows the offline notice alongside an update offer', () => {
    const { el, update } = render();
    versionUpdates.next({ type: 'VERSION_READY', currentVersion: { hash: 'a' }, latestVersion: { hash: 'b' } });
    win.dispatchEvent(new Event('offline'));
    update();
    expect(text(el, 'app-update')).not.toBeNull();
    expect(text(el, 'app-offline')).not.toBeNull();
    win.dispatchEvent(new Event('online'));
  });
});
