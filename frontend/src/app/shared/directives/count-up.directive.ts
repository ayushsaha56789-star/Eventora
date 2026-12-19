import { DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';
import { gsap } from 'gsap';
import { canObserveIntersections, prefersReducedMotion } from './motion';

const grouping = new Intl.NumberFormat('en-IN');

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
  private tween: gsap.core.Tween | null = null;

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
          const state = { value: 0 };
          this.tween = gsap.to(state, {
            value: target,
            duration: 1.4,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = grouping.format(Math.round(state.value));
            },
          });
        },
        { threshold: 0.4 },
      );
      this.observer.observe(el);
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.tween?.kill();
    this.tween = null;
  }
}
