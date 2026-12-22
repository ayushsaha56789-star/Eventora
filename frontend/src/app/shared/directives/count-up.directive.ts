import { DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';
import { canObserveIntersections, prefersReducedMotion } from './motion';

const grouping = new Intl.NumberFormat('en-IN');
const DURATION_MS = 1400;

/** Starts fast and settles gently on the final value (a cubic ease-out). */
export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * Counts a number up from zero when it first scrolls into view. Under reduced motion (or without
 * IntersectionObserver) the final value is written straight away. Mark the element
 * `aria-hidden="true"` and put the plain value next to it for screen readers.
 */
@Directive({ selector: '[evCountUp]' })
export class CountUpDirective {
  readonly evCountUp = input.required<number>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer: IntersectionObserver | null = null;
  private frame = 0;

  constructor() {
    effect(() => {
      const target = this.evCountUp();
      this.stop();
      const el = this.host.nativeElement;
      if (prefersReducedMotion() || !canObserveIntersections()) {
        el.textContent = grouping.format(target);
        return;
      }
      el.textContent = '0';
      this.observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) {
            return;
          }
          this.observer?.disconnect();
          this.observer = null;
          this.count(el, target);
        },
        { threshold: 0.4 },
      );
      this.observer.observe(el);
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** One text update per frame, from 0 to the target over 1.4 s. */
  private count(el: HTMLElement, target: number): void {
    let start: number | null = null;
    const step = (now: number): void => {
      start ??= now;
      const t = Math.min(1, (now - start) / DURATION_MS);
      el.textContent = grouping.format(Math.round(target * easeOutCubic(t)));
      this.frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }
}
