import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';

/** Two-column frame shared by the sign-in and registration pages: form left, photo right. */
@Component({
  selector: 'ev-auth-shell',
  imports: [TranslatePipe, LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="container-page grid gap-10 py-10 lg:grid-cols-[1fr_0.9fr] lg:gap-14 lg:py-14">
      <div class="mx-auto w-full max-w-lg lg:mx-0 lg:pt-6">
        <h1 class="font-display text-4xl leading-tight font-semibold tracking-tight text-ink sm:text-5xl">
          {{ titleKey() | translate }}
        </h1>
        <p class="mt-3 text-lg text-ink-soft">{{ leadKey() | translate }}</p>
        <div class="mt-8">
          <ng-content />
        </div>
      </div>

      <aside class="relative hidden lg:block" aria-hidden="true">
        <div class="sticky top-28 overflow-hidden rounded-5xl border-2 border-edge shadow-pop">
          <img
            src="/images/misc/auth-side.webp"
            alt=""
            width="900"
            height="1200"
            decoding="async"
            class="aspect-[3/4] max-h-[calc(100dvh-9rem)] w-full object-cover"
          />
          <div class="absolute inset-x-5 bottom-5 rounded-3xl border-2 border-edge bg-surface/95 p-5 backdrop-blur">
            <p class="flex items-center gap-2 font-bold text-ink">
              <svg lucideIcon="sparkles" [size]="18" class="text-brand-700"></svg>
              {{ 'auth.side.title' | translate }}
            </p>
            <ul class="mt-3 flex flex-col gap-2 text-sm text-ink-soft">
              @for (point of ['one', 'two', 'three']; track point) {
                <li class="flex items-start gap-2">
                  <svg lucideIcon="check" [size]="16" class="mt-0.5 shrink-0 text-success"></svg>
                  {{ 'auth.side.' + point | translate }}
                </li>
              }
            </ul>
          </div>
        </div>
      </aside>
    </div>
  `,
})
export class AuthShell {
  readonly titleKey = input.required<string>();
  readonly leadKey = input.required<string>();
}

/**
 * Only same-app paths are accepted as a post-login destination, so a crafted
 * `?returnUrl=https://evil.example` link cannot send users off-site.
 */
export function safeReturnUrl(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  if (value.startsWith('/login') || value.startsWith('/register')) {
    return null;
  }
  return value;
}
