import { ViewportScroller } from '@angular/common';
import { provideAppInitializer } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Event as RouterEvent, NavigationEnd, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';
import { SECTION_HOLD_MS, setUpSectionLinks } from './section-links';

/** Stands in for ResizeObserver (jsdom has none) and keeps its callback, so a test can resize the page. */
class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  connected = true;

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.all.push(this);
  }

  static live(): FakeResizeObserver[] {
    return FakeResizeObserver.all.filter((observer) => observer.connected);
  }

  observe(): void {}

  disconnect(): void {
    this.connected = false;
  }

  /** The page is now this tall. */
  static resize(height: number): void {
    for (const observer of FakeResizeObserver.live()) {
      const entry = { contentRect: { height } } as ResizeObserverEntry;
      observer.callback([entry], observer as unknown as ResizeObserver);
    }
  }
}

describe('setUpSectionLinks', () => {
  // The router only makes its scroll events in a bootstrapped app, so the tests make them.
  let routerEvents: Subject<RouterEvent>;
  let scrollToAnchor: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    FakeResizeObserver.all = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    routerEvents = new Subject();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events: routerEvents } },
        provideAppInitializer(setUpSectionLinks),
      ],
    });
    scrollToAnchor = vi
      .spyOn(TestBed.inject(ViewportScroller), 'scrollToAnchor')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The router has moved to `url`: to its fragment, or to `position` when going back. */
  function routerScrolled(url: string, position: [number, number] | null = null): void {
    const fragment = url.split('#')[1] ?? null;
    routerEvents.next(new Scroll(new NavigationEnd(1, url, url), position, fragment));
  }

  it('stops a section below the sticky header, by the gap set in the stylesheet', () => {
    scrollToAnchor.mockRestore();
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) =>
      el === document.documentElement
        ? ({ scrollPaddingTop: '96px' } as CSSStyleDeclaration)
        : real(el),
    );
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const section = document.createElement('section');
    section.id = 'faq';
    section.getBoundingClientRect = () => ({ top: 500, left: 0 }) as DOMRect;
    document.body.append(section);

    TestBed.inject(ViewportScroller).scrollToAnchor('faq');

    expect(scrollTo).toHaveBeenCalledWith({ left: 0, top: 404 });
    section.remove();
  });

  it('jumps back to the linked section each time the page changes height', () => {
    routerScrolled('/#faq');
    expect(FakeResizeObserver.live().length).toBe(1);

    FakeResizeObserver.resize(4000);
    FakeResizeObserver.resize(4000);
    FakeResizeObserver.resize(5200);

    expect(scrollToAnchor.mock.calls).toEqual([
      ['faq', { behavior: 'instant' }],
      ['faq', { behavior: 'instant' }],
    ]);
  });

  it('lets go as soon as the reader scrolls, taps or types', () => {
    let height = 4000;
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
      routerScrolled('/#faq');
      expect(FakeResizeObserver.live().length).toBe(1);

      window.dispatchEvent(new Event(type));
      FakeResizeObserver.resize((height += 100));

      expect(FakeResizeObserver.live()).toEqual([]);
    }
    expect(scrollToAnchor).not.toHaveBeenCalled();
  });

  it('lets go after a while, once the page has had time to fill in', () => {
    routerScrolled('/#faq');
    vi.advanceTimersByTime(SECTION_HOLD_MS - 1);
    expect(FakeResizeObserver.live().length).toBe(1);

    vi.advanceTimersByTime(1);
    FakeResizeObserver.resize(4000);

    expect(FakeResizeObserver.live()).toEqual([]);
    expect(scrollToAnchor).not.toHaveBeenCalled();
  });

  it('holds only the latest section', () => {
    routerScrolled('/#faq');
    routerScrolled('/#packages');
    FakeResizeObserver.resize(4000);

    expect(scrollToAnchor.mock.calls).toEqual([['packages', { behavior: 'instant' }]]);
  });

  it('holds nothing after a link without a section, or on going back', () => {
    routerScrolled('/#faq');
    routerScrolled('/vendors');
    expect(FakeResizeObserver.live()).toEqual([]);

    routerScrolled('/#faq', [0, 1200]);
    expect(FakeResizeObserver.live()).toEqual([]);

    FakeResizeObserver.resize(4000);
    expect(scrollToAnchor).not.toHaveBeenCalled();
  });
});
