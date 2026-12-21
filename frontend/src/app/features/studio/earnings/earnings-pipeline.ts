import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VendorPipeline } from '../../../core/api/studio.models';

type StageKey = keyof VendorPipeline;

const STAGES: readonly { key: StageKey; icon: string }[] = [
  { key: 'requested', icon: 'inbox' },
  { key: 'quoted', icon: 'receipt' },
  { key: 'accepted', icon: 'thumbs-up' },
  { key: 'confirmed', icon: 'calendar-check' },
  { key: 'completed', icon: 'party-popper' },
];

const CLOSED: readonly { key: StageKey; icon: string }[] = [
  { key: 'cancelled', icon: 'ban' },
  { key: 'rejected', icon: 'circle-x' },
];

/**
 * Where the year's booking requests stand, as a horizontal funnel from "Requested" to
 * "Completed", with cancelled and rejected ones set apart. Every bar carries its count as text.
 */
@Component({
  selector: 'ev-earnings-pipeline',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="h-full rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby="ev-earn-pipeline-title">
      <h2 id="ev-earn-pipeline-title" class="flex items-center gap-2 text-lg font-bold text-ink">
        <svg lucideIcon="funnel" [size]="20" class="text-brand-700"></svg>
        {{ 'studioEarnings.pipeline.title' | translate }}
      </h2>
      <p class="mt-1 text-sm text-ink-soft">{{ 'studioEarnings.pipeline.lead' | translate: { year: year() } }}</p>

      <ol class="mt-5 flex flex-col gap-3">
        @for (s of stages(); track s.key; let i = $index) {
          <li class="grid grid-cols-[minmax(7rem,9rem)_1fr] items-center gap-3">
            <span class="flex items-center gap-2 text-sm font-semibold text-ink">
              <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-lavender text-brand-700" aria-hidden="true">
                <svg [lucideIcon]="s.icon" [size]="15"></svg>
              </span>
              {{ 'studioEarnings.pipeline.' + s.key | translate }}
            </span>
            <span class="flex min-w-0 items-center gap-2">
              <span class="h-7 min-w-0 flex-1" aria-hidden="true">
                <span
                  class="funnel-bar block h-full rounded-r-[4px] bg-brand-600 bg-linear-to-r from-brand-600 to-accent-600"
                  [style.width.%]="s.width"
                  [style.min-width.px]="s.count > 0 ? 4 : 0"
                ></span>
              </span>
              <span class="w-8 shrink-0 text-right font-display text-lg font-semibold text-ink tabular-nums">{{ s.count }}</span>
            </span>
          </li>
        }
      </ol>

      <div class="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-5">
        @for (c of closed(); track c.key) {
          <div class="flex items-center gap-3 rounded-2xl border border-line bg-cream/60 px-3 py-2.5">
            <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-ink-soft" aria-hidden="true">
              <svg [lucideIcon]="c.icon" [size]="16"></svg>
            </span>
            <span class="flex flex-col leading-tight">
              <span class="font-display text-lg font-semibold text-ink tabular-nums">{{ c.count }}</span>
              <span class="text-xs font-semibold text-ink-soft">{{ 'studioEarnings.pipeline.' + c.key | translate }}</span>
            </span>
          </div>
        }
      </div>

      <p class="mt-4 text-xs text-ink-mute">{{ 'studioEarnings.pipeline.note' | translate }}</p>
      <a routerLink="/vendor/bookings" class="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:underline">
        {{ 'studioEarnings.pipeline.open' | translate }}
        <svg lucideIcon="arrow-right" [size]="16"></svg>
      </a>
    </section>
  `,
  styles: `
    .funnel-bar {
      transition: width 0.6s var(--ease-out-expo, ease-out);
    }
    @media (forced-colors: active) {
      .funnel-bar {
        forced-color-adjust: none;
        background: CanvasText;
      }
    }
  `,
})
export class EarningsPipeline {
  readonly pipeline = input.required<VendorPipeline>();
  readonly year = input.required<number>();

  /** Bar lengths are relative to the busiest step; the counts are the server's. */
  protected readonly stages = computed(() => {
    const p = this.pipeline();
    const max = Math.max(0, ...STAGES.map((s) => p[s.key]));
    return STAGES.map((s) => ({ ...s, count: p[s.key], width: max > 0 ? (p[s.key] / max) * 100 : 0 }));
  });
  protected readonly closed = computed(() => CLOSED.map((c) => ({ ...c, count: this.pipeline()[c.key] })));
}
