import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Logo } from '../shared/ui/logo';

@Component({
  selector: 'ev-site-footer',
  imports: [RouterLink, TranslatePipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // .dark gives the footer the dark tokens in both modes.
  host: { class: 'dark block bg-night text-ink' },
  template: `
    <div class="container-page grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr]">
      <div class="max-w-sm">
        <ev-logo />
        <p class="mt-6 font-display text-[1.75rem] leading-tight font-normal text-ink">{{ 'footer.tagline' | translate }}</p>
        <p class="mt-3 text-[0.9375rem] leading-relaxed text-ink-soft">{{ 'footer.blurb' | translate }}</p>
        <p class="mt-6 rounded-control border border-line px-4 py-3 text-[0.8125rem] leading-relaxed text-ink-mute">
          {{ 'footer.demoNote' | translate }}
        </p>
      </div>

      <div>
        <h2 class="text-sm font-medium text-ink-mute">{{ 'footer.explore' | translate }}</h2>
        <ul class="mt-4 flex flex-col gap-3 text-[0.9375rem] text-ink-soft">
          <li><a class="transition-colors duration-150 hover:text-ink" routerLink="/vendors">{{ 'nav.vendors' | translate }}</a></li>
          <li><a class="transition-colors duration-150 hover:text-ink" routerLink="/" fragment="events">{{ 'nav.events' | translate }}</a></li>
          <li><a class="transition-colors duration-150 hover:text-ink" routerLink="/" fragment="packages">{{ 'footer.packages' | translate }}</a></li>
          <li><a class="transition-colors duration-150 hover:text-ink" routerLink="/" fragment="faq">{{ 'nav.faq' | translate }}</a></li>
        </ul>
      </div>

      <div>
        <h2 class="text-sm font-medium text-ink-mute">{{ 'footer.account' | translate }}</h2>
        <ul class="mt-4 flex flex-col gap-3 text-[0.9375rem] text-ink-soft">
          <li><a class="transition-colors duration-150 hover:text-ink" routerLink="/register">{{ 'footer.planEvent' | translate }}</a></li>
          <li>
            <a class="transition-colors duration-150 hover:text-ink" routerLink="/register" [queryParams]="{ as: 'vendor' }">{{
              'footer.listBusiness' | translate
            }}</a>
          </li>
          <li><a class="transition-colors duration-150 hover:text-ink" routerLink="/login">{{ 'nav.login' | translate }}</a></li>
        </ul>
      </div>
    </div>
    <div class="border-t border-line">
      <div class="container-page flex flex-col gap-2 py-6 text-xs text-ink-mute sm:flex-row sm:items-center sm:justify-between">
        <p>© {{ year }} Eventora · {{ 'footer.rights' | translate }}</p>
        <p>{{ 'footer.madeIn' | translate }}</p>
      </div>
    </div>
  `,
})
export class SiteFooter {
  protected readonly year = new Date().getFullYear();
}
