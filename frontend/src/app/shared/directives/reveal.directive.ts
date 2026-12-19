import { Directive, ElementRef, afterNextRender, inject, input, DestroyRef } from '@angular/core';
import { gsap } from 'gsap';
import { canObserveIntersections, prefersReducedMotion } from './motion';

/**
 * Fades and lifts an element (or, with `evReveal="stagger"`, its children one by one) the first
 * time it scrolls into view. Does nothing under `prefers-reduced-motion`, so content is never
 * hidden from people who turn animation off.
 */
@Directive({ selector: '[evReveal]' })
export class RevealDirective {
  readonly evReveal = input<'' | 'stagger'>('');
  readonly revealDelay = input(0);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (prefersReducedMotion() || !canObserveIntersections()) {
        return;
      }
      const el = this.host.nativeElement;
      const targets: Element[] = this.evReveal() === 'stagger' ? Array.from(el.children) : [el];
      if (!targets.length) {
        return;
      }
      gsap.set(targets, { autoAlpha: 0, y: 28 });

      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) {
            return;
          }
          observer.disconnect();
          gsap.to(targets, {
            autoAlpha: 1,
            y: 0,
            duration: 0.7,
            ease: 'power3.out',
            delay: this.revealDelay(),
            stagger: targets.length > 1 ? 0.08 : 0,
            clearProps: 'transform,opacity,visibility',
          });
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
      );
      observer.observe(el);

      destroyRef.onDestroy(() => {
        observer.disconnect();
        gsap.killTweensOf(targets);
      });
    });
  }
}
