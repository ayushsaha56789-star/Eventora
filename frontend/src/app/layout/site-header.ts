import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { LanguageSwitcher } from '../shared/ui/language-switcher';
import { Logo } from '../shared/ui/logo';
import { ThemePicker } from '../shared/ui/theme-picker';

interface NavLink {
  labelKey: string;
  link: string;
  fragment?: string;
  exact?: boolean;
}

@Component({
  selector: 'ev-site-header',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LucideDynamicIcon, Logo, LanguageSwitcher, ThemePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'glass sticky top-0 z-40 block border-b border-line/70',
    '(document:keydown.escape)': 'closeMenu()',
  },
  template: `
    <nav class="container-page flex h-[4.5rem] items-center gap-4" [attr.aria-label]="'nav.main' | translate">
      <a routerLink="/" class="shrink-0 rounded-xl" [attr.aria-label]="'nav.homeAria' | translate">
        <ev-logo />
      </a>

      <ul class="ml-6 hidden items-center gap-1 lg:flex">
        @for (item of links; track item.labelKey) {
          <li>
            <a
              class="rounded-full px-3.5 py-2 text-[0.9375rem] font-bold text-ink-soft transition-colors hover:bg-lavender hover:text-ink"
              [routerLink]="item.link"
              [fragment]="item.fragment"
              [routerLinkActive]="item.fragment ? [] : activeClasses"
              [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
              [ariaCurrentWhenActive]="item.fragment ? false : 'page'"
              >{{ item.labelKey | translate }}</a
            >
          </li>
        }
      </ul>

      <div class="ml-auto hidden items-center gap-2 lg:flex">
        <ev-language-switcher />
        <ev-theme-picker />
        @if (auth.user(); as user) {
          <a [routerLink]="auth.homeRoute()" class="btn btn-secondary btn-sm">
            <svg lucideIcon="layout-dashboard" [size]="16"></svg>
            {{ 'nav.dashboard' | translate }}
          </a>
          <button type="button" class="btn btn-ghost btn-sm" (click)="logout()">
            <svg lucideIcon="log-out" [size]="16"></svg>
            {{ 'nav.logout' | translate }}
          </button>
        } @else {
          <a routerLink="/login" class="btn btn-ghost btn-sm">{{ 'nav.login' | translate }}</a>
          <a routerLink="/register" class="btn btn-primary btn-sm">
            {{ 'nav.getStarted' | translate }}
            <svg lucideIcon="arrow-right" [size]="16"></svg>
          </a>
        }
      </div>

      <ev-theme-picker class="ml-auto lg:hidden" />
      <button
        #menuButton
        type="button"
        class="btn btn-icon btn-secondary lg:hidden"
        [attr.aria-expanded]="menuOpen()"
        aria-controls="mobile-menu"
        [attr.aria-label]="(menuOpen() ? 'nav.closeMenu' : 'nav.openMenu') | translate"
        (click)="toggleMenu()"
      >
        <svg [lucideIcon]="menuOpen() ? 'x' : 'menu'" [size]="20"></svg>
      </button>
    </nav>

    @if (menuOpen()) {
      <div
        id="mobile-menu"
        class="max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-t border-line bg-cream lg:hidden"
        role="dialog"
        aria-modal="false"
        [attr.aria-label]="'nav.menu' | translate"
      >
        <div class="container-page flex flex-col gap-1 py-4">
          @for (item of links; track item.labelKey) {
            <a
              class="rounded-2xl px-4 py-3 text-base font-semibold text-ink hover:bg-lavender"
              [routerLink]="item.link"
              [fragment]="item.fragment"
              (click)="closeMenu()"
              >{{ item.labelKey | translate }}</a
            >
          }
          <div class="mt-3 flex items-center justify-between gap-3 border-t border-line pt-4">
            <span class="text-sm font-semibold text-ink-soft">{{ 'lang.label' | translate }}</span>
            <ev-language-switcher />
          </div>
          <div class="mt-3 border-t border-line pt-4">
            <ev-theme-picker [inline]="true" />
          </div>
          <div class="mt-3 grid grid-cols-2 gap-3">
            @if (auth.user()) {
              <a [routerLink]="auth.homeRoute()" class="btn btn-secondary" (click)="closeMenu()">
                {{ 'nav.dashboard' | translate }}
              </a>
              <button type="button" class="btn btn-ghost" (click)="logout()">
                {{ 'nav.logout' | translate }}
              </button>
            } @else {
              <a routerLink="/login" class="btn btn-secondary" (click)="closeMenu()">{{ 'nav.login' | translate }}</a>
              <a routerLink="/register" class="btn btn-primary" (click)="closeMenu()">{{
                'nav.getStarted' | translate
              }}</a>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class SiteHeader {
  protected readonly auth = inject(AuthService);
  protected readonly menuOpen = signal(false);
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly document = inject(DOCUMENT);

  /**
   * Only page links show as active. Section links point at "/" plus a fragment, and the router
   * ignores fragments when matching, so they would otherwise light up on every page.
   */
  protected readonly activeClasses = ['!text-ink', 'bg-lavender'];

  protected readonly links: NavLink[] = [
    { labelKey: 'nav.home', link: '/', exact: true },
    { labelKey: 'nav.vendors', link: '/vendors' },
    { labelKey: 'nav.events', link: '/', fragment: 'events' },
    { labelKey: 'nav.howItWorks', link: '/', fragment: 'how-it-works' },
    { labelKey: 'nav.faq', link: '/', fragment: 'faq' },
  ];

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.menuOpen.set(false));

    // Stop the page behind the open mobile menu from scrolling.
    effect(() => {
      this.document.body.classList.toggle('overflow-hidden', this.menuOpen());
    });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected closeMenu(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      this.menuButton()?.nativeElement.focus();
    }
  }

  protected logout(): void {
    this.menuOpen.set(false);
    this.auth.logout('/');
  }
}
