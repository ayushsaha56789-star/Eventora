import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** Marketing and auth pages: sticky header, page content, footer. */
@Component({
  selector: 'ev-public-layout',
  imports: [RouterOutlet, TranslatePipe, SiteHeader, SiteFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <a
      href="#main"
      class="sr-only-focusable fixed top-3 left-3 z-50 rounded-full bg-ink px-4 py-2 text-sm font-bold text-cream"
      >{{ 'nav.skip' | translate }}</a
    >
    <ev-site-header />
    <main id="main" tabindex="-1" class="flex-1 outline-none">
      <router-outlet />
    </main>
    <ev-site-footer />
  `,
})
export class PublicLayout {}
