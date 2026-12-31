import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SkipLinkDirective } from '../shared/directives/skip-link.directive';
import { CompareTray } from './compare-tray';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** Marketing and auth pages: sticky header, page content, the compare tray, footer. */
@Component({
  selector: 'ev-public-layout',
  imports: [RouterOutlet, SkipLinkDirective, TranslatePipe, SiteHeader, SiteFooter, CompareTray],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <a
      href="#main"
      evSkipLink="main"
      class="sr-only-focusable fixed top-3 left-3 z-50 rounded-control bg-ink px-4 py-2 text-sm font-medium text-cream"
      >{{ 'nav.skip' | translate }}</a
    >
    <ev-site-header />
    <!-- At least a screen tall, so the footer starts below the fold and is not shown, then pushed
         away, while a page loads its content. -->
    <main id="main" tabindex="-1" class="min-h-dvh flex-1 outline-none">
      <router-outlet />
    </main>
    <ev-compare-tray />
    <ev-site-footer />
  `,
})
export class PublicLayout {}
