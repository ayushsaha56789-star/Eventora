import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { AiApi } from '../../core/api/ai-api';
import { AiMessage, AiResult } from '../../core/api/ai.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { VendorCard } from '../../shared/ui/vendor-card';
import { FormAlert } from '../../shared/ui/status-blocks';

/**
 * The structured part of an assistant answer. Figures shown here (budget amounts, vendor prices
 * and ratings) come from the server's own data, never from the model.
 */
@Component({
  selector: 'ev-assistant-result',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, MoneyPipe, VendorCard, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = result();
    @switch (r.kind) {
      @case ('PLAN') {
        @if (r.summary) {
          <p class="text-ink-soft">{{ r.summary }}</p>
        }
        <ol class="mt-3 flex flex-col gap-2">
          @for (step of r.steps; track $index) {
            <li class="flex gap-3 rounded-2xl bg-cream p-3">
              <span class="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
                {{ $index + 1 }}
              </span>
              <div class="min-w-0">
                <p class="font-bold text-ink">{{ step.title }}</p>
                @if (step.detail) {
                  <p class="text-sm text-ink-soft">{{ step.detail }}</p>
                }
                <p class="mt-1 flex flex-wrap gap-2 text-xs font-bold">
                  @if (step.weeksBefore !== null) {
                    <span class="rounded-full bg-lavender px-2 py-0.5 text-brand-700">
                      {{ (step.weeksBefore === 0 ? 'assistant.result.eventWeek' : 'assistant.result.weeksBefore') | translate: { count: step.weeksBefore } }}
                    </span>
                  }
                  @if (step.service; as s) {
                    <a
                      routerLink="/vendors"
                      [queryParams]="{ category: s.code, city: city() || null }"
                      class="rounded-full border border-line px-2 py-0.5 text-brand-700 hover:bg-lavender"
                    >
                      {{ 'assistant.result.browse' | translate: { service: s.name } }}
                    </a>
                  }
                </p>
              </div>
            </li>
          }
        </ol>
      }

      @case ('BUDGET') {
        @if (r.suggestion.sample) {
          <p class="text-xs font-bold text-ink-mute">{{ 'assistant.result.sampleSplit' | translate }}</p>
        }
        <table class="mt-2 w-full text-left text-sm">
          <caption class="sr-only">{{ 'assistant.result.budgetCaption' | translate }}</caption>
          <thead class="text-xs tracking-wide text-ink-mute uppercase">
            <tr>
              <th scope="col" class="py-1 pr-2 font-bold">{{ 'assistant.result.service' | translate }}</th>
              <th scope="col" class="py-1 pr-2 text-right font-bold">{{ 'assistant.result.share' | translate }}</th>
              <th scope="col" class="py-1 text-right font-bold">{{ 'assistant.result.amount' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of r.suggestion.rows; track $index) {
              <tr class="border-t border-line">
                <td class="py-2 pr-2 text-ink">
                  {{ row.name }}
                  @if (row.essential) {
                    <span class="ml-1 rounded-full bg-lavender px-2 py-0.5 text-xs font-bold text-brand-700">
                      {{ 'assistant.result.essential' | translate }}
                    </span>
                  }
                </td>
                <td class="py-2 pr-2 text-right text-ink-soft">{{ row.percent }}%</td>
                <td class="py-2 text-right font-bold text-ink">{{ row.amount === null ? '–' : (row.amount | money) }}</td>
              </tr>
            }
          </tbody>
          @if (r.suggestion.totalBudget !== null) {
            <tfoot>
              <tr class="border-t-2 border-line">
                <th scope="row" class="py-2 pr-2 text-ink">{{ 'assistant.result.total' | translate }}</th>
                <td></td>
                <td class="py-2 text-right font-bold text-ink">{{ r.suggestion.totalBudget | money }}</td>
              </tr>
            </tfoot>
          }
        </table>
        @if (r.suggestion.totalBudget === null) {
          <p class="mt-2 text-sm text-ink-soft">{{ 'assistant.result.noTotal' | translate }}</p>
        }
        @if (r.notes.length) {
          <ul class="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
            @for (note of r.notes; track $index) {
              <li>{{ note }}</li>
            }
          </ul>
        }
        @if (eventId(); as id) {
          <a [routerLink]="['/app/events', id, 'budget']" class="btn btn-secondary btn-sm mt-3">
            <svg lucideIcon="wallet" [size]="16"></svg>
            {{ 'assistant.result.openBudget' | translate }}
          </a>
        }
      }

      @case ('VENDORS') {
        @if (r.picks.length) {
          <ul class="grid gap-4 sm:grid-cols-2">
            @for (pick of r.picks; track pick.vendor.slug) {
              <li class="flex flex-col gap-2">
                <ev-vendor-card [vendor]="pick.vendor" [showFavourite]="false" />
                @if (pick.reason) {
                  <p class="text-sm text-ink-soft">
                    <span class="font-bold text-ink">{{ 'assistant.result.whyFits' | translate }}</span>
                    {{ pick.reason }}
                  </p>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="text-ink-soft">{{ 'assistant.result.noVendors' | translate: { city: r.city } }}</p>
        }
        <a
          routerLink="/vendors"
          [queryParams]="{ city: r.city, category: r.serviceCode }"
          class="btn btn-secondary btn-sm mt-3"
        >
          <svg lucideIcon="search" [size]="16"></svg>
          {{ 'assistant.result.allMatches' | translate: { city: r.city } }}
        </a>
      }

      @case ('THEMES') {
        <ul class="grid gap-3 sm:grid-cols-2">
          @for (theme of r.themes; track $index) {
            <li class="rounded-2xl border border-line bg-surface p-4">
              <p class="font-display text-lg font-semibold text-ink">{{ theme.name }}</p>
              <p class="mt-1 text-sm text-ink-soft">{{ theme.description }}</p>
              @if (theme.colours.length) {
                <p class="mt-2 flex flex-wrap gap-1.5" [attr.aria-label]="'assistant.result.colours' | translate">
                  @for (c of theme.colours; track $index) {
                    <span class="rounded-full bg-lavender px-2 py-0.5 text-xs font-bold text-brand-700">{{ c }}</span>
                  }
                </p>
              }
              @if (theme.ideas.length) {
                <ul class="mt-2 list-disc space-y-0.5 pl-5 text-sm text-ink-soft">
                  @for (idea of theme.ideas; track $index) {
                    <li>{{ idea }}</li>
                  }
                </ul>
              }
            </li>
          }
        </ul>
      }

      @case ('CHECKLIST') {
        <ul class="flex flex-col gap-2">
          @for (item of r.items; track $index) {
            <li class="flex flex-wrap items-start justify-between gap-2 rounded-2xl bg-cream p-3">
              <div class="min-w-0">
                <p class="font-bold text-ink">{{ item.title }}</p>
                @if (item.note) {
                  <p class="text-sm text-ink-soft">{{ item.note }}</p>
                }
              </div>
              <p class="flex flex-wrap gap-1.5 text-xs font-bold">
                <span
                  class="rounded-full px-2 py-0.5"
                  [class]="item.priority === 'HIGH' ? 'bg-danger-soft text-danger' : 'bg-lavender text-brand-700'"
                >
                  {{ 'planning.checklist.priority.' + item.priority | translate }}
                </span>
                @if (item.daysBefore !== null) {
                  <span class="rounded-full border border-line px-2 py-0.5 text-ink-soft">
                    {{ (item.daysBefore === 0 ? 'assistant.result.onTheDay' : 'assistant.result.daysBefore') | translate: { count: item.daysBefore } }}
                  </span>
                }
              </p>
            </li>
          }
        </ul>
        @if (applyError(); as err) {
          <div class="mt-3">
            <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
          </div>
        }
        @if (r.appliedAt) {
          <p class="mt-3 flex flex-wrap items-center gap-2 text-sm font-bold text-success">
            <svg lucideIcon="circle-check" [size]="18"></svg>
            {{ 'assistant.result.applied' | translate }}
            @if (eventId(); as id) {
              <a [routerLink]="['/app/events', id, 'checklist']" class="text-brand-700 hover:underline">
                {{ 'assistant.result.openChecklist' | translate }}
              </a>
            }
          </p>
        } @else if (r.items.length && canEdit()) {
          <button type="button" class="btn btn-primary btn-sm mt-3" (click)="apply()" [disabled]="applying()">
            @if (applying()) {
              <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
            } @else {
              <svg lucideIcon="list-checks" [size]="16"></svg>
            }
            {{ 'assistant.result.apply' | translate: { count: r.items.length } }}
          </button>
        } @else if (r.items.length) {
          <p class="mt-3 text-sm text-ink-mute">{{ 'assistant.result.viewerOnly' | translate }}</p>
        }
      }

      @case ('BUDGET_EXPLANATION') {
        <dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded-2xl bg-cream p-3">
            <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'assistant.result.totalBudget' | translate }}</dt>
            <dd class="font-bold text-ink">{{ r.totals.totalBudget === null ? '–' : (r.totals.totalBudget | money) }}</dd>
          </div>
          <div class="rounded-2xl bg-cream p-3">
            <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'assistant.result.committed' | translate }}</dt>
            <dd class="font-bold text-ink">{{ r.totals.committed | money }}</dd>
          </div>
          <div class="rounded-2xl bg-cream p-3">
            <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'assistant.result.paid' | translate }}</dt>
            <dd class="font-bold text-ink">{{ r.totals.paid | money }}</dd>
          </div>
          <div class="rounded-2xl bg-cream p-3">
            <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'assistant.result.remaining' | translate }}</dt>
            <dd class="font-bold" [class]="(r.totals.remaining ?? 0) < 0 ? 'text-danger' : 'text-ink'">
              {{ r.totals.remaining === null ? '–' : (r.totals.remaining | money) }}
            </dd>
          </div>
        </dl>
        @if (r.points.length) {
          <ul class="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
            @for (point of r.points; track $index) {
              <li>{{ point }}</li>
            }
          </ul>
        }
        @if (eventId(); as id) {
          <a [routerLink]="['/app/events', id, 'budget']" class="btn btn-secondary btn-sm mt-3">
            <svg lucideIcon="wallet" [size]="16"></svg>
            {{ 'assistant.result.openBudget' | translate }}
          </a>
        }
      }
    }
  `,
})
export class AssistantResult {
  private readonly ai = inject(AiApi);

  readonly result = input.required<AiResult>();
  readonly messageId = input.required<number>();
  /** The event the answer is about, for links to its planning pages. */
  readonly eventId = input<number | null>(null);
  /** The event's city, for vendor search links. */
  readonly city = input<string | null>(null);
  /** Viewers can read an answer but not add its tasks. */
  readonly canEdit = input(false);
  /** The message after its checklist was added, with `appliedAt` set. */
  readonly updated = output<AiMessage>();
  readonly added = output<number>();

  protected readonly applying = signal(false);
  protected readonly applyError = signal<ApiError | null>(null);

  protected apply(): void {
    if (this.applying()) {
      return;
    }
    this.applying.set(true);
    this.applyError.set(null);
    this.ai
      .applyChecklist(this.messageId())
      .pipe(finalize(() => this.applying.set(false)))
      .subscribe({
        next: (res) => {
          this.updated.emit(res.message);
          this.added.emit(res.added);
        },
        error: (err: unknown) => this.applyError.set(toApiError(err)),
      });
  }
}
