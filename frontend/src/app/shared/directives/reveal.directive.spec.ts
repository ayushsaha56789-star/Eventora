import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RevealDirective } from './reveal.directive';

@Component({
  imports: [RevealDirective],
  template: `
    <section evReveal><p>Single</p></section>
    <ul evReveal="stagger"><li>One</li><li><a href="#two">Two</a></li></ul>
  `,
})
class Host {}

/** Stands in for IntersectionObserver and keeps its callback, so a test can say what is on screen. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly targets: Element[] = [];
  connected = true;

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeObserver.all.push(this);
  }

  /** The observers still waiting for an answer. */
  static live(): FakeObserver[] {
    return FakeObserver.all.filter((observer) => observer.connected && observer.targets.length > 0);
  }

  observe(el: Element): void {
    this.targets.push(el);
  }

  disconnect(): void {
    this.connected = false;
    this.targets.length = 0;
  }

  /** Answers for everything it watches, as the browser does just after a frame is drawn. */
  report(isIntersecting: boolean): void {
    const entries = this.targets.map((target) => ({ target, isIntersecting }) as unknown as IntersectionObserverEntry);
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

describe('RevealDirective', () => {
  let animate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    FakeObserver.all = [];
    // jsdom has no Web Animations API.
    animate = vi.fn(() => ({ cancel: vi.fn() }));
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true });
  });

  afterEach(() => {
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function allowMotion(): void {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    vi.stubGlobal('IntersectionObserver', FakeObserver);
  }

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  /** Every observer still waiting gets the same answer (none is shared between the two reveals). */
  function reportAll(isIntersecting: boolean): void {
    for (const observer of FakeObserver.live()) {
      observer.report(isIntersecting);
    }
  }

  function hidden(el: Element): boolean {
    const style = (el as HTMLElement).style;
    return style.visibility === 'hidden' || style.opacity === '0';
  }

  /** The elements animated, in order, with the timing each was given. */
  function animated(): { el: Element; delay: number; fill: string }[] {
    return animate.mock.contexts.map((el, i) => {
      const options = animate.mock.calls[i][1] as KeyframeAnimationOptions;
      return { el: el as Element, delay: options.delay as number, fill: options.fill as string };
    });
  }

  it('never hides or animates content when the user prefers reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }));
    vi.stubGlobal('IntersectionObserver', FakeObserver);

    const root = await render();
    for (const el of root.querySelectorAll('section, li')) {
      expect(hidden(el)).toBe(false);
    }
    expect(FakeObserver.all).toEqual([]);
    expect(animate).not.toHaveBeenCalled();
  });

  it('leaves content visible where IntersectionObserver is missing', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    vi.stubGlobal('IntersectionObserver', undefined);

    const root = await render();
    for (const el of root.querySelectorAll('section, li')) {
      expect(hidden(el)).toBe(false);
    }
  });

  it('changes nothing until the browser says where things are', async () => {
    allowMotion();

    const root = await render();
    for (const el of root.querySelectorAll('section, li')) {
      expect(hidden(el)).toBe(false);
    }
    // One question per reveal, asked of the whole viewport.
    expect(FakeObserver.live().map((observer) => observer.options?.rootMargin)).toEqual([undefined, undefined]);
  });

  it('leaves what is on screen at first alone: never hidden, never re-animated', async () => {
    allowMotion();

    const root = await render();
    reportAll(true);

    for (const el of root.querySelectorAll('section, li')) {
      expect(hidden(el)).toBe(false);
    }
    expect(animate).not.toHaveBeenCalled();
    expect(FakeObserver.live()).toEqual([]);
  });

  it('hides what starts off screen until it scrolls into view, then animates it in', async () => {
    allowMotion();

    const root = await render();
    reportAll(false);
    const section = root.querySelector('section')!;
    const items = Array.from(root.querySelectorAll('li'));
    expect(hidden(section)).toBe(true);
    expect(items.every(hidden)).toBe(true);
    // The stagger host itself stays visible; only its children animate.
    expect(hidden(root.querySelector('ul')!)).toBe(false);
    expect(animate).not.toHaveBeenCalled();
    // Now watching for the top edge to come 8% clear of the bottom of the screen.
    expect(FakeObserver.live().map((observer) => observer.options?.rootMargin)).toEqual([
      '0px 0px -8% 0px',
      '0px 0px -8% 0px',
    ]);

    reportAll(false);
    expect(hidden(section)).toBe(true);

    reportAll(true);
    expect(hidden(section)).toBe(false);
    expect(items.some(hidden)).toBe(false);
    expect(section.style.transform).toBe('');
    expect(animated()).toEqual([
      { el: section, delay: 0, fill: 'backwards' },
      { el: items[0], delay: 0, fill: 'backwards' },
      { el: items[1], delay: 80, fill: 'backwards' },
    ]);
    expect(FakeObserver.live()).toEqual([]);
  });

  it('reveals hidden content when something inside it gets keyboard focus', async () => {
    allowMotion();

    const root = await render();
    reportAll(false);
    root.querySelector('a')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    expect(Array.from(root.querySelectorAll('li')).some(hidden)).toBe(false);
    // The section was not focused, so it still waits.
    expect(hidden(root.querySelector('section')!)).toBe(true);
  });

  it('never reads layout, so it adds no layout work however many reveals a page has', async () => {
    allowMotion();
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    const computed = vi.spyOn(window, 'getComputedStyle');

    await render();
    reportAll(false);
    reportAll(true);

    expect(rect).not.toHaveBeenCalled();
    expect(computed).not.toHaveBeenCalled();
  });
});
