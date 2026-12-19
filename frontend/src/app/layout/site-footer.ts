import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Logo } from '../shared/ui/logo';

@Component({
  selector: 'ev-site-footer',
  imports: [RouterLink, TranslatePipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-ink text-cream' },
  template: `
    <footer class="container-page grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
      <div class="max-w-sm">
        <ev-logo tone="light" />
        <p class="mt-4 text-sm leading-relaxed text-cream/75">{{ 'footer.blurb' | translate }}</p>
        <p class="mt-4 rounded-2xl border border-cream/15 bg-white/5 px-4 py-3 text-xs leading-relaxed text-cream/70">
          {{ 'footer.demoNote' | translate }}
        </p>
      </div>

      <div>
        <h2 class="text-sm font-extrabold tracking-wider text-peach uppercase">{{ 'footer.explore' | translate }}</h2>
        <ul class="mt-4 flex flex-col gap-2.5 text-sm text-cream/80">
          <li><a class="hover:text-white hover:underline" routerLink="/vendors">{{ 'nav.vendors' | translate }}</a></li>
          <li><a class="hover:text-white hover:underline" routerLink="/" fragment="events">{{ 'nav.events' | translate }}</a></li>
          <li><a class="hover:text-white hover:underline" routerLink="/" fragment="packages">{{ 'footer.packages' | translate }}</a></li>
          <li><a class="hover:text-white hover:underline" routerLink="/" fragment="faq">{{ 'nav.faq' | translate }}</a></li>
        </ul>
      </div>

      <div>
        <h2 class="text-sm font-extrabold tracking-wider text-peach uppercase">{{ 'footer.account' | translate }}</h2>
        <ul class="mt-4 flex flex-col gap-2.5 text-sm text-cream/80">
          <li><a class="hover:text-white hover:underline" routerLink="/register">{{ 'footer.planEvent' | translate }}</a></li>
          <li>
            <a class="hover:text-white hover:underline" routerLink="/register" [queryParams]="{ as: 'vendor' }">{{
              'footer.listBusiness' | translate
            }}</a>
          </li>
          <li><a class="hover:text-white hover:underline" routerLink="/login">{{ 'nav.login' | translate }}</a></li>
        </ul>
      </div>
    </footer>
    <div class="border-t border-cream/10">
      <div class="container-page flex flex-col gap-2 py-5 text-xs text-cream/60 sm:flex-row sm:items-center sm:justify-between">
        <p>© {{ year }} Eventora · {{ 'footer.rights' | translate }}</p>
        <p>{{ 'footer.madeIn' | translate }}</p>
      </div>
    </div>
  `,
})
export class SiteFooter {
  protected readonly year = new Date().getFullYear();
}
