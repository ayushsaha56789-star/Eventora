import { DestroyRef, Directive, ElementRef, afterNextRender, effect, inject, input } from '@angular/core';
import { canObserveIntersections, prefersReducedMotion } from './motion';

/**
 * True when the browser says the visitor wants to save data (Chrome's "Lite"/Save-Data), or that
 * the connection is 3G or slower, where a background video would crowd out the page itself.
 * Browsers without the Network Information API (Safari, Firefox) report neither.
 */
function wantsToSaveData(): boolean {
  const nav = globalThis.navigator as
    | (Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    | undefined;
  const connection = nav?.connection;
  return connection?.saveData === true || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
}

/** Whether background videos may play here at all. Without it, only the poster image shows. */
export function canAutoplayVideo(): boolean {
  return !prefersReducedMotion() && canObserveIntersections() && !wantsToSaveData();
}

/**
 * Plays a muted, looping decorative video only while it is on screen, and never when the visitor
 * asked for reduced motion, to save data, or is on a slow connection (the poster image shows instead). Bind
 * `[evAutoplayPaused]` to the page's pause control so people can stop the motion (WCAG 2.2.2).
 *
 * `<video evAutoplay [evAutoplayPaused]="paused()" muted loop playsinline preload="none" poster="…">`
 */
@Directive({ selector: 'video[evAutoplay]' })
export class AutoplayVideoDirective {
  /** Holds the video still while true. */
  readonly evAutoplayPaused = input(false);

  private readonly video = inject<ElementRef<HTMLVideoElement>>(ElementRef).nativeElement;
  private enabled = false;
  private inView = false;

  constructor() {
    // Autoplay policies require muted inline playback; set the properties, not just attributes.
    this.video.muted = true;
    this.video.defaultMuted = true;
    this.video.playsInline = true;

    effect(() => this.sync(this.evAutoplayPaused()));

    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (!canAutoplayVideo()) {
        return;
      }
      this.enabled = true;
      const observer = new IntersectionObserver(
        (entries) => {
          this.inView = entries.some((entry) => entry.isIntersecting);
          this.sync(this.evAutoplayPaused());
        },
        { threshold: 0.2 },
      );
      observer.observe(this.video);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        this.video.pause();
      });
    });
  }

  private sync(paused: boolean): void {
    if (!this.enabled) {
      return;
    }
    if (this.inView && !paused) {
      // play() rejects if the browser still blocks it or the file is missing; the poster stays.
      this.video.play()?.catch(() => undefined);
    } else {
      this.video.pause();
    }
  }
}
