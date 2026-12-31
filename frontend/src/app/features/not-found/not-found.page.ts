import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'ev-not-found-page',
  imports: [RouterLink, TranslatePipe, LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="grid min-h-[70dvh] place-items-center py-16 text-center">
      <div class="container-page max-w-xl">
        <p
          class="font-display text-[clamp(5rem,3rem+9vw,8.5rem)] leading-none font-normal tracking-[-0.02em] text-ink-mute tabular-nums"
          aria-hidden="true"
        >
          404
        </p>
        <h1 class="section-title mt-4">{{ 'notFound.title' | translate }}</h1>
        <p class="section-lead mx-auto">{{ 'notFound.body' | translate }}</p>
        <div class="mt-8 flex flex-wrap justify-center gap-3">
          <a routerLink="/" class="btn btn-primary">
            <svg lucideIcon="house" [size]="18"></svg>
            {{ 'notFound.home' | translate }}
          </a>
          <a routerLink="/vendors" class="btn btn-secondary">
            <svg lucideIcon="search" [size]="18"></svg>
            {{ 'nav.vendors' | translate }}
          </a>
          @if (auth.isAuthenticated()) {
            <a [routerLink]="auth.homeRoute()" class="btn btn-ghost">{{
              'nav.dashboard' | translate
            }}</a>
          }
        </div>
      </div>
    </section>
  `,
})
export class NotFoundPage {
  protected readonly auth = inject(AuthService);
}
