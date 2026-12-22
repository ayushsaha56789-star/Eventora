import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CountUpDirective, easeOutCubic } from './count-up.directive';

@Component({
  imports: [CountUpDirective],
  template: `<span [evCountUp]="value()"></span>`,
})
class Host {
  readonly value = signal(125000);
}

/** Stands in for IntersectionObserver and keeps its callback, so a test can scroll things into view. */
class FakeObserver {
  static last: FakeObserver | null = null;

  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeObserver.last = this;
  }

  observe(): void {}
  disconnect(): void {}

  enter(): void {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

describe('CountUpDirective', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('span')!;
  }

  it('writes the final value straight away under reduced motion, grouped the Indian way', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }));
    vi.stubGlobal('IntersectionObserver', FakeObserver);

    expect((await render()).textContent).toBe('1,25,000');
  });

  it('counts up from zero, one step a frame, once it is in view', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    vi.stubGlobal('IntersectionObserver', FakeObserver);

    const el = await render();
    expect(el.textContent).toBe('0');

    // Angular schedules its own rendering with animation frames too, so take over frames only now.
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    FakeObserver.last!.enter();
    frames.shift()!(1000);
    expect(el.textContent).toBe('0');
    frames.shift()!(1700); // halfway through the 1.4 s
    expect(el.textContent).toBe('1,09,375');
    frames.shift()!(2400);
    expect(el.textContent).toBe('1,25,000');
    expect(frames).toEqual([]);
  });

  it('eases out: quick at first, settling on the final value', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBe(0.875);
    expect(easeOutCubic(1)).toBe(1);
  });
});
