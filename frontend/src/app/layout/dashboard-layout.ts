import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { SkipLinkDirective } from '../shared/directives/skip-link.directive';
import { Role } from '../core/api/api.models';
import { AuthService } from '../core/auth/auth.service';
import { DemoBadge } from '../shared/ui/demo-badge';
import { LanguageSwitcher } from '../shared/ui/language-switcher';
import { Logo } from '../shared/ui/logo';
import { ThemePicker } from '../shared/ui/theme-picker';
import { NotificationBell } from '../shared/ui/notification-bell';

interface DashNavItem {
  labelKey: string;
  icon: string;
  /** Route for items that work today; items without one are shown as "Soon". */
  link?: string;
  /** Overview links match exactly; the others stay active on their detail pages. */
  exact?: boolean;
}

const NAV: Record<Role, DashNavItem[]> = {
  CUSTOMER: [
    { labelKey: 'dash.nav.overview', icon: 'layout-dashboard', link: '/app', exact: true },
    { labelKey: 'dash.nav.findVendors', icon: 'search', link: '/vendors' },
    { labelKey: 'dash.nav.favourites', icon: 'heart', link: '/app/favourites' },
    { labelKey: 'dash.nav.myEvents', icon: 'calendar-heart', link: '/app/events' },
    { labelKey: 'dash.nav.bookings', icon: 'ticket', link: '/app/bookings' },
    { labelKey: 'dash.nav.messages', icon: 'messages-square', link: '/app/messages' },
    // Budget, checklist, guests and invitation are tabs of each event, reached from "My events".
    { labelKey: 'dash.nav.assistant', icon: 'bot', link: '/app/assistant' },
    { labelKey: 'dash.nav.complaints', icon: 'flag', link: '/app/complaints' },
  ],
  VENDOR: [
    { labelKey: 'dash.nav.overview', icon: 'layout-dashboard', link: '/vendor', exact: true },
    { labelKey: 'dash.nav.requests', icon: 'inbox', link: '/vendor/bookings' },
    { labelKey: 'dash.nav.messages', icon: 'messages-square', link: '/vendor/messages' },
    { labelKey: 'dash.nav.availability', icon: 'calendar-days', link: '/vendor/calendar' },
    { labelKey: 'dash.nav.profile', icon: 'store', link: '/vendor/profile' },
    { labelKey: 'dash.nav.photos', icon: 'images', link: '/vendor/photos' },
    { labelKey: 'dash.nav.services', icon: 'package', link: '/vendor/services' },
    { labelKey: 'dash.nav.earnings', icon: 'trending-up', link: '/vendor/earnings' },
    { labelKey: 'dash.nav.reviews', icon: 'star', link: '/vendor/reviews' },
    { labelKey: 'dash.nav.complaints', icon: 'flag', link: '/vendor/complaints' },
  ],
  ADMIN: [
    { labelKey: 'dash.nav.overview', icon: 'layout-dashboard', link: '/admin', exact: true },
    { labelKey: 'dash.nav.vendorApprovals', icon: 'shield-check', link: '/admin/vendors' },
    { labelKey: 'dash.nav.users', icon: 'users', link: '/admin/users' },
    { labelKey: 'dash.nav.categories', icon: 'layout-grid', link: '/admin/categories' },
    { labelKey: 'dash.nav.adminBookings', icon: 'ticket', link: '/admin/bookings' },
    { labelKey: 'dash.nav.adminPayments', icon: 'wallet', link: '/admin/payments' },
    { labelKey: 'dash.nav.adminReviews', icon: 'star', link: '/admin/reviews' },
    { labelKey: 'dash.nav.adminComplaints', icon: 'flag', link: '/admin/complaints' },
    { labelKey: 'dash.nav.adminReports', icon: 'chart-column', link: '/admin/reports' },
    { labelKey: 'dash.nav.adminSettings', icon: 'settings', link: '/admin/settings' },
    { labelKey: 'dash.nav.adminActivity', icon: 'history', link: '/admin/activity' },
  ],
};

/** Signed-in area: role-aware sidebar (drawer on small screens) and a top bar. */
@Component({
  selector: 'ev-dashboard-layout',
  imports: [
    RouterOutlet,
    SkipLinkDirective,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    LucideDynamicIcon,
    Logo,
    LanguageSwitcher,
    DemoBadge,
    NotificationBell,
    ThemePicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh bg-cream', '(document:keydown.escape)': 'navOpen.set(false)' },
  template: `
    <a
      href="#dash-main"
      evSkipLink="dash-main"
      class="sr-only-focusable fixed top-3 left-3 z-50 rounded-full bg-ink px-4 py-2 text-sm font-bold text-cream"
      >{{ 'nav.skip' | translate }}</a
    >

    <div class="lg:grid lg:min-h-dvh lg:grid-cols-[17rem_1fr]">
      @if (navOpen()) {
        <button
          type="button"
          class="fixed inset-0 z-30 bg-night/60 lg:hidden"
          [attr.aria-label]="'nav.closeMenu' | translate"
          (click)="navOpen.set(false)"
        ></button>
      }

      <aside
        id="dash-nav"
        class="fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-line bg-surface transition-transform duration-300 ease-(--ease-out-expo) lg:sticky lg:top-0 lg:h-dvh lg:w-auto lg:translate-x-0"
        [class.-translate-x-full]="!navOpen()"
        [class.translate-x-0]="navOpen()"
      >
        <div class="flex h-[4.5rem] items-center justify-between px-5">
          <a routerLink="/" [attr.aria-label]="'nav.homeAria' | translate"><ev-logo [size]="30" /></a>
          <button
            type="button"
            class="btn btn-icon btn-ghost lg:hidden"
            [attr.aria-label]="'nav.closeMenu' | translate"
            (click)="navOpen.set(false)"
          >
            <svg lucideIcon="x" [size]="20"></svg>
          </button>
        </div>

        <p class="px-5 pt-2 pb-3 text-xs font-extrabold tracking-wider text-ink-mute uppercase">
          {{ 'roles.' + (auth.role() ?? 'CUSTOMER') | translate }}
        </p>

        <nav class="flex-1 overflow-y-auto px-3" [attr.aria-label]="'dash.nav.label' | translate">
          <ul class="flex flex-col gap-1">
            @for (item of nav(); track item.labelKey) {
              <li>
                @if (item.link) {
                  <a
                    [routerLink]="item.link"
                    routerLinkActive="!bg-brand-600 bg-linear-120 from-brand-600 to-accent-600 !text-white shadow-pop-sm"
                    [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
                    ariaCurrentWhenActive="page"
                    class="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[0.9375rem] font-semibold text-ink transition-[background-color,transform] duration-200 hover:translate-x-0.5 hover:bg-lavender"
                    (click)="navOpen.set(false)"
                  >
                    <svg [lucideIcon]="item.icon" [size]="18"></svg>
                    {{ item.labelKey | translate }}
                  </a>
                } @else {
                  <span
                    class="flex cursor-not-allowed items-center gap-3 rounded-2xl px-3 py-2.5 text-[0.9375rem] font-semibold text-ink-mute"
                    aria-disabled="true"
                  >
                    <svg [lucideIcon]="item.icon" [size]="18"></svg>
                    {{ item.labelKey | translate }}
                    <span class="badge ml-auto bg-lavender text-brand-700">{{ 'common.soon' | translate }}</span>
                  </span>
                }
              </li>
            }
          </ul>
        </nav>

        <div class="border-t border-line p-3">
          <a
            routerLink="/account"
            routerLinkActive="!bg-lavender"
            ariaCurrentWhenActive="page"
            class="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[0.9375rem] font-semibold text-ink hover:bg-lavender"
            (click)="navOpen.set(false)"
          >
            <svg lucideIcon="settings" [size]="18"></svg>
            {{ 'dash.nav.account' | translate }}
          </a>
          <button
            type="button"
            class="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[0.9375rem] font-semibold text-ink hover:bg-lavender"
            (click)="auth.logout('/')"
          >
            <svg lucideIcon="log-out" [size]="18"></svg>
            {{ 'nav.logout' | translate }}
          </button>
        </div>
      </aside>

      <div class="flex min-w-0 flex-col">
        <header
          class="glass sticky top-0 z-20 flex h-[4.5rem] items-center gap-3 border-b border-line/70 px-4 sm:px-8"
        >
          <button
            type="button"
            class="btn btn-icon btn-secondary lg:hidden"
            aria-controls="dash-nav"
            [attr.aria-expanded]="navOpen()"
            [attr.aria-label]="'nav.openMenu' | translate"
            (click)="navOpen.set(true)"
          >
            <svg lucideIcon="menu" [size]="20"></svg>
          </button>
          <div class="ml-auto flex items-center gap-3">
            <ev-language-switcher />
            <ev-theme-picker />
            @if (auth.user()) {
              <ev-notification-bell />
            }
            @if (auth.user(); as user) {
              <div class="hidden items-center gap-3 sm:flex">
                <span
                  class="grid size-10 place-items-center rounded-full bg-linear-135 from-brand-600 to-accent-600 font-extrabold text-white shadow-pop-sm"
                  aria-hidden="true"
                  >{{ initials() }}</span
                >
                <div class="leading-tight">
                  <p class="text-sm font-bold text-ink">{{ user.fullName }}</p>
                  <p class="text-xs text-ink-mute">{{ user.email }}</p>
                </div>
                @if (user.demo) {
                  <ev-demo-badge />
                }
              </div>
            }
          </div>
        </header>

        <main id="dash-main" tabindex="-1" class="flex-1 px-4 py-8 outline-none sm:px-8">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class DashboardLayout {
  protected readonly auth = inject(AuthService);
  protected readonly navOpen = signal(false);

  protected readonly nav = computed(() => NAV[this.auth.role() ?? 'CUSTOMER']);
  protected readonly initials = computed(() => {
    const name = this.auth.user()?.fullName ?? '';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase();
  });
}
