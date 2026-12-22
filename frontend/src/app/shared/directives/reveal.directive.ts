import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { canObserveIntersections, prefersReducedMotion } from './motion';

/** The reveal's motion: a 28 px lift and fade over 0.7 s, children 80 ms apart. */
const LIFT = 'translateY(28px)';
const DURATION_MS = 700;
const STAGGER_MS = 80;
/** Eases out like a quartic curve (what GSAP calls power3.out, which this replaced). */
const EASING = 'cubic-bezier(0.25, 1, 0.5, 1)';

/**
 * Fades and lifts an element (or, with `evReveal="stagger"`, its children one by one) as it
 * scrolls into view. What is already on screen when the page first draws is left as it is, so
 * the first screen is readable as soon as it is drawn and nothing visible blinks out. What starts
 * further down is hidden until it scrolls into view or something inside it gets keyboard focus.
 * Does nothing under `prefers-reduced-motion`, so content is never hidden from people who turn
 * animation off.
 *
 * Performance: it never reads layout. IntersectionObserver says where the element is (its first
 * answer comes just after the first paint), and the motion is a Web Animation of opacity and
 * transform, which the browser can run off the main thread. So many reveals on a page, or sections
 * the browser skips until they near the screen (`content-visibility`), cost no extra layout work.
 */
@Directive({ selector: '[evReveal]' })
export class RevealDirective {
  readonly evReveal = input<'' | 'stagger'>('');
  readonly revealDelay = input(0);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly animations: Animation[] = [];
  private readonly onFocus = (): void => this.show();
  private observer: IntersectionObserver | null = null;
  private pending: HTMLElement[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.observer?.disconnect();
      this.host.removeEventListener('focusin', this.onFocus);
      for (const animation of this.animations) {
        animation.cancel();
      }
    });

    afterNextRender(() => {
      if (prefersReducedMotion() || !canObserveIntersections()) {
        return;
      }
      const targets = this.targets();
      if (targets.length === 0) {
        return;
      }
      // First, is any of it showing? Asked against the whole viewport, so even a sliver stays put.
      this.observer = new IntersectionObserver((entries) => {
        this.observer?.disconnect();
        this.observer = null;
        if (!entries.some((entry) => entry.isIntersecting)) {
          this.hide(targets);
        }
      });
      this.observer.observe(this.host);
    });
  }

  private targets(): HTMLElement[] {
    const el = this.host;
    return this.evReveal() === 'stagger' ? (Array.from(el.children) as HTMLElement[]) : [el];
  }

  /**
   * Hides off-screen content until it is seen. Opacity only (not visibility), so links and buttons
   * inside stay in the tab order; focusing one reveals the block.
   */
  private hide(targets: HTMLElement[]): void {
    this.pending = targets;
    for (const el of targets) {
      el.style.opacity = '0';
      el.style.transform = LIFT;
    }
    this.host.addEventListener('focusin', this.onFocus, { once: true });
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.show();
        }
      },
      // Once its top edge passes 92% of the way down the screen.
      { rootMargin: '0px 0px -8% 0px' },
    );
    this.observer.observe(this.host);
  }

  /** Brings hidden content in, once. */
  private show(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.host.removeEventListener('focusin', this.onFocus);
    const targets = this.pending;
    this.pending = [];
    const delay = this.revealDelay() * 1000;
    targets.forEach((el, i) => {
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
      if (typeof el.animate !== 'function') {
        return;
      }
      // `fill: 'backwards'` holds the hidden frame through each child's stagger delay; when the
      // animation ends nothing is left behind on the element.
      this.animations.push(
        el.animate([{ opacity: 0, transform: LIFT }, { opacity: 1, transform: 'none' }], {
          duration: DURATION_MS,
          delay: delay + i * STAGGER_MS,
          easing: EASING,
          fill: 'backwards',
        }),
      );
    });
  }
}
