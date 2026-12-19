import { DOCUMENT, Directive, inject, input } from '@angular/core';

/**
 * In-page link that moves focus to the element with the given id: `<a href="#main" evSkipLink="main">`.
 * A bare `href="#main"` would resolve against `<base href="/">` and load the home page instead.
 */
@Directive({
  selector: 'a[evSkipLink]',
  host: { '(click)': 'skip($event)' },
})
export class SkipLinkDirective {
  private readonly document = inject(DOCUMENT);
  readonly target = input.required<string>({ alias: 'evSkipLink' });

  protected skip(event: Event): void {
    const el = this.document.getElementById(this.target());
    if (!el) {
      return;
    }
    event.preventDefault();
    if (!el.hasAttribute('tabindex')) {
      el.setAttribute('tabindex', '-1');
    }
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'start' });
  }
}
