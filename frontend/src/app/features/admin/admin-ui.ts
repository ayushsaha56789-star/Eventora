import {
  ChangeDetectionStrategy,
  Component,
  Pipe,
  PipeTransform,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ADMIN_SEARCH_MAX,
  ComplaintStatus,
  ReviewStatus,
  UserStatus,
} from '../../core/api/admin.models';
import { PaymentRecordStatus, VerificationStatus } from '../../core/api/api.models';
import { ApiError } from '../../core/api/api-error';
import { DateStyle, formatDate, indiaToday } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';
import { ErrorState } from '../../shared/ui/status-blocks';
import { ReasonForm } from '../bookings/booking-action';

export const VERIFICATION_TONES: Record<VerificationStatus, string> = {
  PENDING: 'bg-warning-soft text-warning',
  APPROVED: 'bg-success-soft text-success',
  REJECTED: 'bg-danger-soft text-danger',
  SUSPENDED: 'bg-cream text-ink-soft ring-1 ring-line',
};

export const USER_STATUS_TONES: Record<UserStatus, string> = {
  ACTIVE: 'bg-success-soft text-success',
  SUSPENDED: 'bg-danger-soft text-danger',
};

export const REVIEW_TONES: Record<ReviewStatus, string> = {
  PUBLISHED: 'bg-success-soft text-success',
  HIDDEN: 'bg-cream text-ink-soft ring-1 ring-line',
  FLAGGED: 'bg-warning-soft text-warning',
};

export const COMPLAINT_TONES: Record<ComplaintStatus, string> = {
  OPEN: 'bg-warning-soft text-warning',
  IN_REVIEW: 'bg-raised text-brand-700',
  RESOLVED: 'bg-success-soft text-success',
  CLOSED: 'bg-cream text-ink-soft ring-1 ring-line',
};

export const PAYMENT_RECORD_TONES: Record<PaymentRecordStatus, string> = {
  RECORDED: 'bg-warning-soft text-warning',
  CONFIRMED: 'bg-success-soft text-success',
  FAILED: 'bg-danger-soft text-danger',
};

/** The day in India on which an instant fell, as `YYYY-MM-DD`; empty for a missing or broken value. */
export function indiaDayOf(instant: string | null | undefined): string {
  const time = instant ? Date.parse(instant) : NaN;
  return Number.isNaN(time) ? '' : indiaToday(new Date(time));
}

/** `{{ '2026-12-10T09:00:00Z' | adminDay }}` → "10 Dec 2026": the India date of an instant. Impure to follow a language switch. */
@Pipe({ name: 'adminDay', pure: false })
export class AdminDayPipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(instant: string | null | undefined, style: DateStyle = 'medium'): string {
    return formatDate(indiaDayOf(instant), this.language.current(), style);
  }
}

/** A value from the address bar if it is one of `allowed`, otherwise undefined ("all"). */
export function parseChoiceParam<T extends string>(value: string | null | undefined, allowed: readonly T[]): T | undefined {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** Search text from the address bar: trimmed, capped, and undefined when empty. */
export function parseSearchParam(value: string | null | undefined): string | undefined {
  const text = (value ?? '').trim().slice(0, ADMIN_SEARCH_MAX);
  return text ? text : undefined;
}

/** True when the server answered 404 for a whole list: this backend doesn't have the tool yet. */
export function isMissingEndpoint(error: ApiError | null): boolean {
  return error?.status === 404;
}

/**
 * A failed admin list. A 404 means the endpoint isn't on this server yet, which is said plainly
 * instead of showing an error; anything else is the usual error panel with a retry button.
 */
@Component({
  selector: 'ev-admin-load-error',
  imports: [LucideDynamicIcon, TranslatePipe, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (missing()) {
      <div
        role="status"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-edge bg-cream px-6 py-10 text-center"
      >
        <span class="grid size-10 place-items-center rounded-control bg-raised text-ink-soft" aria-hidden="true">
          <svg lucideIcon="circle-dashed" [size]="18"></svg>
        </span>
        <p class="font-display text-xl font-medium text-ink">{{ 'admin.notOnServer.title' | translate }}</p>
        <p class="max-w-md text-sm text-ink-soft">{{ 'admin.notOnServer.body' | translate }}</p>
        <button type="button" class="btn btn-secondary btn-sm mt-1" (click)="retry.emit()">
          <svg lucideIcon="refresh-cw" [size]="16"></svg>
          {{ 'admin.notOnServer.check' | translate }}
        </button>
      </div>
    } @else {
      <ev-error-state [error]="error()" (retry)="retry.emit()" />
    }
  `,
})
export class AdminLoadError {
  readonly error = input.required<ApiError>();
  readonly retry = output<void>();
  protected readonly missing = computed(() => isMissingEndpoint(this.error()));
}

/** Previous / next links for a list whose page lives in `?page=` (1-based). */
@Component({
  selector: 'ev-admin-pager',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (totalPages() > 1) {
      <nav class="mt-6 flex items-center justify-center gap-3" [attr.aria-label]="'admin.pages' | translate">
        @if (page() > 1) {
          <a
            routerLink="."
            [queryParams]="{ page: page() > 2 ? page() - 1 : null }"
            queryParamsHandling="merge"
            class="btn btn-secondary btn-sm"
          >
            <svg lucideIcon="chevron-left" [size]="16"></svg>
            {{ 'common.previous' | translate }}
          </a>
        }
        <span class="text-sm font-medium text-ink">
          {{ 'admin.pageOf' | translate: { page: page(), total: totalPages() } }}
        </span>
        @if (page() < totalPages()) {
          <a routerLink="." [queryParams]="{ page: page() + 1 }" queryParamsHandling="merge" class="btn btn-secondary btn-sm">
            {{ 'common.next' | translate }}
            <svg lucideIcon="chevron-right" [size]="16"></svg>
          </a>
        }
      </nav>
    }
  `,
})
export class AdminPager {
  /** 1-based. */
  readonly page = input.required<number>();
  readonly totalPages = input.required<number>();
}

/**
 * A search box that writes `?q=` (and drops `?page=`), so searches can be shared and go back. On a phone
 * the box takes the whole row and the buttons go under it, so the hint inside it isn't cut off.
 */
@Component({
  selector: 'ev-admin-search',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form role="search" class="flex w-full max-w-xl flex-wrap items-center gap-2" (submit)="submit($event)">
      <label [for]="fieldId()" class="sr-only">{{ labelKey() | translate }}</label>
      <div class="relative min-w-0 grow basis-full sm:basis-0">
        <svg lucideIcon="search" [size]="16" class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-mute"></svg>
        <input
          [id]="fieldId()"
          type="search"
          class="input pl-10"
          [attr.maxlength]="max"
          [placeholder]="(hintKey() ?? labelKey()) | translate"
          [value]="text()"
          (input)="text.set($any($event.target).value)"
        />
      </div>
      <button type="submit" class="btn btn-secondary btn-sm">{{ 'admin.search' | translate }}</button>
      @if (value()) {
        <button type="button" class="btn btn-ghost btn-sm" (click)="clear()">{{ 'admin.clearSearch' | translate }}</button>
      }
    </form>
  `,
})
export class AdminSearch {
  private readonly router = inject(Router);

  readonly fieldId = input.required<string>();
  readonly labelKey = input.required<string>();
  /** A shorter text for inside the box, when the label is too long to fit there. The label stays the field's name. */
  readonly hintKey = input<string | undefined>(undefined);
  /** The search currently applied (from the address bar). */
  readonly value = input<string | undefined>(undefined);

  protected readonly max = ADMIN_SEARCH_MAX;
  protected readonly text = linkedSignal(() => this.value() ?? '');

  protected submit(event: Event): void {
    event.preventDefault();
    this.go(parseSearchParam(this.text()) ?? null);
  }

  protected clear(): void {
    this.text.set('');
    this.go(null);
  }

  private go(q: string | null): void {
    void this.router.navigate([], { queryParams: { q, page: null }, queryParamsHandling: 'merge' });
  }
}

/** Filter chips that write one query parameter (and drop `?page=`). `undefined` is "All". */
@Component({
  selector: 'ev-admin-filter',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="-mx-1 overflow-x-auto px-1 pb-1" [attr.aria-label]="labelKey() | translate">
      <ul class="flex gap-2">
        @for (choice of choices(); track choice ?? '') {
          <li>
            <a
              routerLink="."
              [queryParams]="params(choice)"
              queryParamsHandling="merge"
              class="chip whitespace-nowrap"
              [attr.aria-current]="choice === value() ? 'page' : null"
            >
              {{ (choice ? keyPrefix() + choice : 'admin.all') | translate }}
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
})
export class AdminFilter {
  /** Query parameter name, such as `status`. */
  readonly param = input.required<string>();
  readonly options = input.required<readonly string[]>();
  readonly value = input<string | undefined>(undefined);
  /** i18n prefix for each option, such as `status.`. */
  readonly keyPrefix = input.required<string>();
  readonly labelKey = input.required<string>();
  /** Offer "All" first (default). */
  readonly allowAll = input(true);

  protected readonly choices = computed<(string | undefined)[]>(() =>
    this.allowAll() ? [undefined, ...this.options()] : [...this.options()],
  );

  protected params(choice: string | undefined): Record<string, string | null> {
    return { [this.param()]: choice ?? null, page: null };
  }
}

/**
 * Asks before an admin action. Actions that need a reason show the reason form; the rest show a
 * short "are you sure" line with the confirm button.
 */
@Component({
  selector: 'ev-admin-confirm',
  imports: [LucideDynamicIcon, TranslatePipe, ReasonForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-control border border-line bg-cream p-4">
      <p class="text-sm font-medium text-ink">{{ messageKey() | translate: params() }}</p>
      <div class="mt-3">
        @if (needsReason()) {
          <ev-reason-form
            [fieldId]="fieldId()"
            [labelKey]="reasonLabelKey()"
            [hintKey]="reasonHintKey()"
            [submitKey]="confirmKey()"
            [busy]="busy()"
            [danger]="danger()"
            (submitted)="confirmed.emit($event)"
            (cancelled)="cancelled.emit()"
          />
        } @else {
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="btn btn-sm"
              [class]="danger() ? 'bg-danger-strong text-white' : 'btn-primary'"
              [disabled]="busy()"
              (click)="confirmed.emit(null)"
            >
              @if (busy()) {
                <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
              }
              {{ confirmKey() | translate }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="cancelled.emit()">
              {{ 'bookings.detail.keep' | translate }}
            </button>
          </div>
        }
      </div>
    </div>
  `,
})
export class AdminConfirm {
  readonly fieldId = input.required<string>();
  readonly messageKey = input.required<string>();
  readonly params = input<Record<string, unknown>>({});
  readonly confirmKey = input.required<string>();
  readonly needsReason = input(false);
  readonly reasonLabelKey = input('admin.reason');
  readonly reasonHintKey = input('admin.reasonHint');
  readonly danger = input(false);
  readonly busy = input(false);
  /** The trimmed reason, or null when none was asked for. */
  readonly confirmed = output<string | null>();
  readonly cancelled = output<void>();
}

/** Errors meaning the page shows an old state; the answer is to load the list again. */
export const ADMIN_STALE_CODES: ReadonlySet<string> = new Set([
  'CONCURRENT_UPDATE',
  'DATA_CONFLICT',
  'NOT_FOUND',
  'INVALID_VERIFICATION_TRANSITION',
  'INVALID_REVIEW_STATUS',
  'INVALID_COMPLAINT_TRANSITION',
  'SETTING_UNKNOWN',
]);

/** A failed admin action, with "Refresh" when the page is out of date. */
@Component({
  selector: 'ev-admin-action-error',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let err = error();
    <div role="alert" class="flex flex-wrap items-start gap-3 rounded-control border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">
      <svg lucideIcon="circle-exclamation-point" [size]="18" class="mt-0.5 shrink-0"></svg>
      <p class="min-w-0 flex-1 font-medium">
        @if (err.status === 404 && err.code === 'NOT_FOUND') {
          {{ 'admin.actionMissing' | translate }}
        } @else {
          {{ err.i18nKey | translate: { fallback: err.message } }}
        }
      </p>
      @if (stale()) {
        <button type="button" class="btn btn-secondary btn-sm" (click)="refresh.emit()">
          <svg lucideIcon="refresh-cw" [size]="16"></svg>
          {{ 'common.refresh' | translate }}
        </button>
      }
    </div>
  `,
})
export class AdminActionError {
  readonly error = input.required<ApiError>();
  readonly refresh = output<void>();
  protected readonly stale = computed(() => ADMIN_STALE_CODES.has(this.error().code));
}
