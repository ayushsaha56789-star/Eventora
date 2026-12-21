import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Logo } from '../shared/ui/logo';

@Component({
  selector: 'ev-site-footer',
  imports: [RouterLink, TranslatePipe, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // .dark gives the footer the dark tokens in both modes.
  host: { class: 'dark relative block overflow-hidden bg-night text-ink' },
  template: `
    <div class="aurora opacity-25" aria-hidden="true"></div>
    <div class="container-page relative pt-16">
      <p class="font-display text-[clamp(2.75rem,1.4rem+6vw,6.5rem)] leading-[0.92] font-extrabold tracking-[-0.045em]">
        <span class="text-gradient animate-gradient-pan">{{ 'footer.tagline' | translate }}</span>
      </p>
    </div>
    <footer class="container-page relative grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
      <div class="max-w-sm">
        <ev-logo />
        <p class="mt-4 text-sm leading-relaxed text-ink-soft">{{ 'footer.blurb' | translate }}</p>
        <p class="mt-4 rounded-2xl border border-line bg-surface/60 px-4 py-3 text-xs leading-relaxed text-ink-mute">
          {{ 'footer.demoNote' | translate }}
        </p>
      </div>

      <div>
        <h2 class="text-xs font-extrabold tracking-[0.14em] text-ink-mute uppercase">{{ 'footer.explore' | translate }}</h2>
        <ul class="mt-4 flex flex-col gap-2.5 text-[0.9375rem] font-semibold text-ink-soft">
          <li><a class="transition-colors hover:text-ink hover:underline" routerLink="/vendors">{{ 'nav.vendors' | translate }}</a></li>
          <li><a class="transition-colors hover:text-ink hover:underline" routerLink="/" fragment="events">{{ 'nav.events' | translate }}</a></li>
          <li><a class="transition-colors hover:text-ink hover:underline" routerLink="/" fragment="packages">{{ 'footer.packages' | translate }}</a></li>
          <li><a class="transition-colors hover:text-ink hover:underline" routerLink="/" fragment="faq">{{ 'nav.faq' | translate }}</a></li>
        </ul>
      </div>

      <div>
        <h2 class="text-xs font-extrabold tracking-[0.14em] text-ink-mute uppercase">{{ 'footer.account' | translate }}</h2>
        <ul class="mt-4 flex flex-col gap-2.5 text-[0.9375rem] font-semibold text-ink-soft">
          <li><a class="transition-colors hover:text-ink hover:underline" routerLink="/register">{{ 'footer.planEvent' | translate }}</a></li>
          <li>
            <a class="transition-colors hover:text-ink hover:underline" routerLink="/register" [queryParams]="{ as: 'vendor' }">{{
              'footer.listBusiness' | translate
            }}</a>
          </li>
          <li><a class="transition-colors hover:text-ink hover:underline" routerLink="/login">{{ 'nav.login' | translate }}</a></li>
        </ul>
      </div>
    </footer>
    <div class="relative border-t border-line">
      <div class="container-page flex flex-col gap-2 py-5 text-xs text-ink-mute sm:flex-row sm:items-center sm:justify-between">
        <p>© {{ year }} Eventora · {{ 'footer.rights' | translate }}</p>
        <p>{{ 'footer.madeIn' | translate }}</p>
      </div>
    </div>
  `,
})
export class SiteFooter {
  protected readonly year = new Date().getFullYear();
}
