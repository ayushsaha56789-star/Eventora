import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Review } from '../../core/api/studio.models';
import { indiaToday } from '../../core/format/dates';
import { EvDatePipe } from '../../shared/pipes/date-time.pipes';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { RatingStars } from './rating-stars';

/** The India calendar day of an instant (`2026-12-01T20:00:00Z` → `2026-12-02`), or '' if it isn't one. */
export function indiaDayOf(instant: string | null | undefined): string {
  const ms = instant ? Date.parse(instant) : NaN;
  return Number.isNaN(ms) ? '' : indiaToday(new Date(ms));
}

/**
 * One verified review: the stars, the customer's words, who wrote it (first name and initial only)
 * and for which event, and the vendor's public reply. Anything projected (the vendor's reply form)
 * goes at the bottom.
 */
@Component({
  selector: 'ev-review-card',
  imports: [LucideDynamicIcon, TranslatePipe, EvDatePipe, DemoBadge, RatingStars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let r = review();
    <article
      class="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6"
      [attr.aria-label]="'reviews.card.label' | translate: { name: r.customerName, rating: r.rating }"
    >
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex min-w-0 items-center gap-3">
          <span
            class="grid size-11 shrink-0 place-items-center rounded-full bg-brand-600 bg-linear-to-br from-brand-600 to-accent-600 font-display text-lg font-semibold text-white"
            aria-hidden="true"
          >
            {{ initial() }}
          </span>
          <div class="min-w-0">
            <p class="truncate font-bold text-ink">{{ r.customerName }}</p>
            <p class="text-sm text-ink-mute">
              {{ r.eventType ? ('cat.event.' + r.eventType | translate: { fallback: r.eventTypeName }) : r.eventTypeName }}
              @if (eventDay()) {
                · {{ eventDay() | evDate: 'month' }}
              }
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          @if (r.verified) {
            <span class="badge bg-success-soft text-success" [attr.title]="'reviews.card.verifiedHint' | translate">
              <svg lucideIcon="badge-check" [size]="14"></svg>
              {{ 'reviews.card.verified' | translate }}
            </span>
          }
          @if (r.demo) {
            <ev-demo-badge />
          }
        </div>
      </header>

      <div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <ev-rating-stars [value]="r.rating" [size]="18" />
          @if (postedOn()) {
            <span class="text-xs font-semibold text-ink-mute">
              {{ 'reviews.card.posted' | translate: { date: (postedOn() | evDate) } }}
            </span>
          }
        </div>
        @if (r.title) {
          <h3 class="mt-3 font-display text-lg leading-snug font-semibold text-ink">{{ r.title }}</h3>
        }
        <p class="mt-2 leading-relaxed break-words whitespace-pre-line text-ink-soft">{{ r.body }}</p>
      </div>

      @if (r.reply; as reply) {
        <div class="rounded-2xl border-l-4 border-brand-400 bg-brand-50/70 px-4 py-3">
          <p class="flex flex-wrap items-center gap-2 text-sm font-bold text-brand-800">
            <svg lucideIcon="reply" [size]="16"></svg>
            @if (ownReply()) {
              {{ 'reviews.card.yourReply' | translate }}
            } @else if (vendorName()) {
              {{ 'reviews.card.replyFrom' | translate: { name: vendorName() } }}
            } @else {
              {{ 'reviews.card.reply' | translate }}
            }
          </p>
          <p class="mt-1 text-sm leading-relaxed break-words whitespace-pre-line text-ink-soft">{{ reply.body }}</p>
          @if (replyDay()) {
            <p class="mt-1 text-xs text-ink-mute">
              {{ (replyEdited() ? 'reviews.card.replyEdited' : 'reviews.card.replyPosted') | translate: { date: (replyDay() | evDate) } }}
            </p>
          }
        </div>
      }

      <ng-content />
    </article>
  `,
})
export class ReviewCard {
  readonly review = input.required<Review>();
  /** The business's name, for "Reply from …" on public pages. */
  readonly vendorName = input<string | null>(null);
  /** On the vendor's own page the reply is "Your reply". */
  readonly ownReply = input(false);

  protected readonly initial = computed(() => this.review().customerName.trim().charAt(0).toUpperCase() || '?');
  protected readonly eventDay = computed(() => (/^\d{4}-\d{2}$/.test(this.review().eventMonth) ? `${this.review().eventMonth}-01` : ''));
  protected readonly postedOn = computed(() => indiaDayOf(this.review().createdAt));
  protected readonly replyDay = computed(() => {
    const reply = this.review().reply;
    return reply ? indiaDayOf(reply.updatedAt || reply.createdAt) : '';
  });
  protected readonly replyEdited = computed(() => {
    const reply = this.review().reply;
    return !!reply && !!reply.updatedAt && reply.updatedAt !== reply.createdAt;
  });
}
