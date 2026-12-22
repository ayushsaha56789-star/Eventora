import { DOCUMENT, ViewportScroller } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';
import { Router, Scroll } from '@angular/router';

/** What a reader does to scroll the page themselves. Scripted scrolling fires none of these. */
const READER_INPUT = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/** How long a section is held in place: enough for the home page to fill in on a slow connection. */
export const SECTION_HOLD_MS = 10_000;

/**
 * Makes section links ("/" plus a fragment, such as "/#faq") land on their section. Run it once,
 * from an app initializer, after the router is set up with `anchorScrolling: 'enabled'`.
 *
 * - The section stops below the sticky header, leaving the gap the browser keeps for its own
 *   in-page jumps (`scroll-padding-top` on <html> in styles.css).
 * - The section stays in place while the page fills in. The router scrolls to it once, but the
 *   page can change around it afterwards: on the home page the feed adds blocks above it, the card
 *   lists are built as they near the screen, and the sections the browser skipped are drawn at
 *   their real height. A smooth scroll fixes its end point when it starts, so it would stop short.
 *   So after each move to a section, whenever the page's height changes, jump back to it, until
 *   the reader scrolls, taps or types, or SECTION_HOLD_MS pass.
 */
export function setUpSectionLinks(): void {
  const doc = inject(DOCUMENT);
  const win = doc.defaultView;
  const scroller = inject(ViewportScroller);
  scroller.setOffset(() => [
    0,
    parseFloat(win?.getComputedStyle(doc.documentElement).scrollPaddingTop ?? '') || 0,
  ]);

  if (!win || typeof ResizeObserver === 'undefined') {
    return;
  }

  let release: (() => void) | null = null;

  function hold(anchor: string): () => void {
    let height = doc.body.getBoundingClientRect().height;
    const observer = new ResizeObserver((entries) => {
      const next = entries[entries.length - 1].contentRect.height;
      if (next !== height) {
        height = next;
        scroller.scrollToAnchor(anchor, { behavior: 'instant' });
      }
    });
    const stop = (): void => {
      observer.disconnect();
      win!.clearTimeout(timer);
      for (const type of READER_INPUT) {
        win!.removeEventListener(type, stop, true);
      }
      if (release === stop) {
        release = null;
      }
    };
    const timer = win!.setTimeout(stop, SECTION_HOLD_MS);
    for (const type of READER_INPUT) {
      win!.addEventListener(type, stop, { capture: true, passive: true });
    }
    observer.observe(doc.body);
    return stop;
  }

  const subscription = inject(Router).events.subscribe((event) => {
    if (!(event instanceof Scroll)) {
      return;
    }
    release?.();
    // Going back restores the old position instead, and a link without a fragment goes to the top.
    release = event.anchor && !event.position ? hold(event.anchor) : null;
  });

  inject(DestroyRef).onDestroy(() => {
    subscription.unsubscribe();
    release?.();
  });
}
