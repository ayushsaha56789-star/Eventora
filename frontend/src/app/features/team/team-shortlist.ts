import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { ShortlistApi } from '../../core/api/team-api';
import { Shortlist, ShortlistItem, Vote } from '../../core/api/team.models';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { ShortlistPicker } from './shortlist-picker';
import { compareIds, rankShortlist, topPickIds } from './team-helpers';

/** Replaces the item with the same id, or adds it at the end. */
export function withItem(list: Shortlist, item: ShortlistItem): Shortlist {
  const found = list.items.some((i) => i.id === item.id);
  return { ...list, items: found ? list.items.map((i) => (i.id === item.id ? item : i)) : [...list.items, item] };
}

/**
 * The vendors and packages the team is considering, best voted first. Every member votes (one
 * like or dislike each, which they can change or take back); the owner and editors add options.
 * The counts shown are always the server's, so two people voting at once can't see wrong totals.
 */
@Component({
  selector: 'ev-team-shortlist',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    PricePipe,
    CategoryVisual,
    DemoBadge,
    PendingFeature,
    EmptyState,
    ErrorState,
    FormAlert,
    ShortlistPicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card p-5 sm:p-6" aria-labelledby="ev-team-shortlist">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ev-team-shortlist" class="font-display text-lg font-medium text-ink">{{ 'team.shortlist.title' | translate }}</h2>
          <p class="mt-1 max-w-xl text-sm text-ink-soft">{{ 'team.shortlist.lead' | translate }}</p>
        </div>
        @if (list(); as l) {
          <div class="flex flex-wrap gap-2">
            @if (compare().length) {
              <a class="btn btn-secondary btn-sm" routerLink="/compare" [queryParams]="{ ids: compare().join(',') }">
                <svg lucideIcon="git-compare-arrows" [size]="16"></svg>
                {{ 'team.shortlist.compare' | translate }}
              </a>
            }
            @if (l.canAdd && !picking()) {
              <button type="button" class="btn btn-primary btn-sm" [disabled]="l.items.length >= l.limit" (click)="picking.set(true)">
                <svg lucideIcon="plus" [size]="16"></svg>
                {{ 'team.shortlist.add' | translate }}
              </button>
            }
          </div>
        }
      </div>

      @if (resource.isLoading() && !list()) {
        <div class="mt-4 flex flex-col gap-3" aria-busy="true">
          <div class="skeleton h-28 rounded-card"></div>
          <div class="skeleton h-28 rounded-card"></div>
        </div>
      } @else if (pending()) {
        <div class="mt-4">
          <ev-pending-feature icon="thumbs-up" [heading]="'team.shortlist.pendingTitle' | translate" />
        </div>
      } @else if (loadError(); as err) {
        <div class="mt-4"><ev-error-state [error]="err" (retry)="resource.reload()" /></div>
      } @else if (list(); as l) {
        @if (l.canAdd && l.items.length >= l.limit) {
          <p class="mt-3 text-sm text-ink-soft">{{ 'team.shortlist.full' | translate: { limit: l.limit } }}</p>
        }
        @if (!l.canVote) {
          <p class="mt-3 flex items-start gap-2 text-sm text-ink-soft">
            <svg lucideIcon="info" [size]="16" class="mt-0.5 shrink-0"></svg>
            {{ 'team.shortlist.closed' | translate }}
          </p>
        }

        @if (picking()) {
          <div class="mt-4">
            <ev-shortlist-picker
              [eventId]="l.eventId"
              [city]="city()"
              [items]="l.items"
              (added)="onAdded($event)"
              (closed)="picking.set(false)"
            />
          </div>
        }

        <ul class="mt-4 flex flex-col gap-3">
          @for (item of ranked(); track item.id) {
            @let ups = upVoters(item);
            @let downs = downVoters(item);
            <li
              class="rounded-card border border-line bg-surface p-3 sm:p-4"
              [class.ring-2]="top().has(item.id)"
              [class.ring-brand-300]="top().has(item.id)"
              [attr.data-item]="item.id"
            >
              <div class="flex gap-3 sm:gap-4">
                <div class="size-20 shrink-0 overflow-hidden rounded-control sm:size-24" [class.grayscale]="!item.available">
                  <ev-category-visual
                    [imageUrl]="item.vendor.coverImageUrl"
                    [icon]="item.vendor.primaryCategory.icon"
                    [seed]="item.vendor.slug"
                    [compact]="true"
                  />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    @if (top().has(item.id)) {
                      <span class="badge bg-raised text-brand-800">
                        <svg lucideIcon="trophy" [size]="13"></svg>
                        {{ 'team.shortlist.topPick' | translate }}
                      </span>
                    }
                    @if (!item.available) {
                      <span class="badge bg-raised text-ink-soft ring-1 ring-line">{{ 'team.shortlist.unavailable' | translate }}</span>
                    }
                    @if (item.vendor.demo || item.package?.demo) {
                      <ev-demo-badge />
                    }
                  </div>
                  <p class="mt-1 font-medium text-ink">
                    <a class="hover:underline" [routerLink]="['/vendors', item.vendor.slug]">{{ item.vendor.businessName }}</a>
                  </p>
                  <p class="text-sm text-ink-soft">
                    {{ 'cat.vendor.' + item.vendor.primaryCategory.code | translate: { fallback: item.vendor.primaryCategory.name } }}
                    · {{ item.vendor.city }}
                  </p>
                  <p class="mt-1 text-sm text-ink">
                    @if (item.package; as p) {
                      <span class="font-medium">{{ p.name }}</span>
                      ·
                      @if (p.demo) {
                        {{ 'price.samplePrice' | translate }}:
                      }
                      {{ p.price | price: p.priceUnit }}
                    } @else {
                      <span class="text-ink-soft">{{ 'team.shortlist.anyPackage' | translate }}</span>
                    }
                  </p>
                  @if (item.note) {
                    <p class="mt-2 rounded-control bg-raised px-3 py-2 text-sm text-ink-soft">“{{ item.note }}”</p>
                  }
                  <p class="mt-2 text-xs text-ink-mute">
                    {{ 'team.shortlist.addedBy' | translate: { name: item.addedBy.name, when: (item.addedAt | evDateTime: 'relative') } }}
                  </p>
                </div>
              </div>

              <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  class="btn btn-sm"
                  [class]="item.myVote === 'UP' ? 'btn-primary' : 'btn-secondary'"
                  [attr.aria-pressed]="item.myVote === 'UP'"
                  [attr.aria-label]="'team.shortlist.like' | evCountKey: item.up | translate: { count: item.up, name: item.vendor.businessName }"
                  [disabled]="!l.canVote || !item.available || voting() === item.id"
                  (click)="vote(item, 'UP')"
                >
                  <svg lucideIcon="thumbs-up" [size]="16"></svg>
                  {{ item.up }}
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  [class]="item.myVote === 'DOWN' ? 'btn-primary' : 'btn-secondary'"
                  [attr.aria-pressed]="item.myVote === 'DOWN'"
                  [attr.aria-label]="'team.shortlist.dislike' | evCountKey: item.down | translate: { count: item.down, name: item.vendor.businessName }"
                  [disabled]="!l.canVote || !item.available || voting() === item.id"
                  (click)="vote(item, 'DOWN')"
                >
                  <svg lucideIcon="thumbs-down" [size]="16"></svg>
                  {{ item.down }}
                </button>
                <div class="ml-auto flex flex-wrap gap-2">
                  @if (l.canAdd && item.available && item.package) {
                    <a
                      class="btn btn-ghost btn-sm"
                      [routerLink]="['/vendors', item.vendor.slug, 'book']"
                      [queryParams]="{ package: item.package.id, event: l.eventId }"
                    >
                      <svg lucideIcon="calendar-check" [size]="16"></svg>
                      {{ 'team.shortlist.book' | translate }}
                    </a>
                  }
                  @if (item.canRemove) {
                    <button type="button" class="btn btn-ghost btn-sm text-danger" (click)="confirming.set(item.id)">
                      <svg lucideIcon="trash-2" [size]="16"></svg>
                      {{ 'team.shortlist.remove' | translate }}
                    </button>
                  }
                </div>
              </div>

              @if (ups.length || downs.length) {
                <div class="mt-2 flex flex-col gap-0.5 text-xs text-ink-mute">
                  @if (ups.length) {
                    <p>{{ 'team.shortlist.likedBy' | translate: { names: ups } }}</p>
                  }
                  @if (downs.length) {
                    <p>{{ 'team.shortlist.dislikedBy' | translate: { names: downs } }}</p>
                  }
                </div>
              }

              @if (rowError()?.id === item.id) {
                <div class="mt-3">
                  <ev-form-alert tone="danger">{{ rowError()!.error.i18nKey | translate: { fallback: rowError()!.error.message } }}</ev-form-alert>
                </div>
              }

              @if (confirming() === item.id) {
                <div class="mt-3 rounded-control border border-danger/30 bg-danger-soft p-4" role="alertdialog" [attr.aria-labelledby]="'ev-sl-rm-' + item.id">
                  <p [id]="'ev-sl-rm-' + item.id" class="font-medium text-ink">
                    {{ 'team.shortlist.removeConfirm' | translate: { name: item.package?.name ?? item.vendor.businessName } }}
                  </p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    <button type="button" class="btn btn-sm btn-primary" [disabled]="removing() === item.id" (click)="remove(item)">
                      @if (removing() === item.id) {
                        <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                      }
                      {{ 'team.shortlist.removeYes' | translate }}
                    </button>
                    <button type="button" class="btn btn-sm btn-ghost" (click)="confirming.set(null)">{{ 'common.cancel' | translate }}</button>
                  </div>
                </div>
              }
            </li>
          } @empty {
            @if (!picking()) {
              <li>
                <ev-empty-state
                  icon="thumbs-up"
                  [heading]="'team.shortlist.emptyTitle' | translate"
                  [body]="(l.canAdd ? 'team.shortlist.emptyBody' : 'team.shortlist.emptyBodyViewer') | translate"
                />
              </li>
            }
          }
        </ul>
      }
    </section>
  `,
})
export class TeamShortlist {
  private readonly api = inject(ShortlistApi);
  private readonly notices = inject(NoticeService);

  readonly eventId = input.required<number>();
  /** The event's city, for the vendor search. */
  readonly city = input<string | null>(null);

  protected readonly resource = rxResource({
    params: () => this.eventId(),
    stream: ({ params }) => this.api.list(params),
  });
  /** The loaded shortlist, with the changes the server confirmed since. */
  protected readonly list = linkedSignal<Shortlist | undefined>(() =>
    this.resource.hasValue() ? this.resource.value() : undefined,
  );
  private readonly error = computed<ApiError | null>(() => {
    const err = this.resource.error();
    return err ? toApiError(err) : null;
  });
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  protected readonly ranked = computed(() => rankShortlist(this.list()?.items ?? []));
  protected readonly top = computed(() => topPickIds(this.list()?.items ?? []));
  protected readonly compare = computed(() => compareIds(this.ranked()));

  protected readonly picking = signal(false);
  protected readonly voting = signal<number | null>(null);
  protected readonly confirming = signal<number | null>(null);
  protected readonly removing = signal<number | null>(null);
  protected readonly rowError = signal<{ id: number; error: ApiError } | null>(null);

  protected upVoters(item: ShortlistItem): string {
    return this.names(item, 'UP');
  }

  protected downVoters(item: ShortlistItem): string {
    return this.names(item, 'DOWN');
  }

  private names(item: ShortlistItem, vote: Vote): string {
    return item.votes
      .filter((v) => v.vote === vote)
      .map((v) => v.name)
      .join(', ');
  }

  /** Pressing the vote already given takes it back. */
  protected vote(item: ShortlistItem, vote: Vote): void {
    const eventId = this.list()?.eventId;
    if (eventId === undefined || this.voting() !== null) {
      return;
    }
    this.voting.set(item.id);
    this.rowError.set(null);
    this.api
      .vote(eventId, item.id, item.myVote === vote ? null : vote)
      .pipe(finalize(() => this.voting.set(null)))
      .subscribe({
        next: (saved) => this.list.update((l) => (l ? withItem(l, saved) : l)),
        error: (err: unknown) => this.rowError.set({ id: item.id, error: toApiError(err) }),
      });
  }

  protected remove(item: ShortlistItem): void {
    const eventId = this.list()?.eventId;
    if (eventId === undefined) {
      return;
    }
    this.removing.set(item.id);
    this.rowError.set(null);
    this.api
      .remove(eventId, item.id)
      .pipe(finalize(() => this.removing.set(null)))
      .subscribe({
        next: () => {
          this.confirming.set(null);
          this.list.update((l) => (l ? { ...l, items: l.items.filter((i) => i.id !== item.id) } : l));
          this.notices.show({
            tone: 'success',
            key: 'team.shortlist.removed',
            params: { name: item.package?.name ?? item.vendor.businessName },
          });
        },
        error: (err: unknown) => {
          this.confirming.set(null);
          this.rowError.set({ id: item.id, error: toApiError(err) });
        },
      });
  }

  protected onAdded(item: ShortlistItem): void {
    this.list.update((l) => (l ? withItem(l, item) : l));
    this.picking.set(false);
    this.notices.show({
      tone: 'success',
      key: 'team.shortlist.added',
      params: { name: item.package?.name ?? item.vendor.businessName },
    });
  }
}
