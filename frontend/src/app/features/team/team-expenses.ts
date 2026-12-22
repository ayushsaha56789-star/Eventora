import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { BudgetApi } from '../../core/api/planning-api';
import { ExpenseShareApi } from '../../core/api/team-api';
import { EventMember, SharedExpense } from '../../core/api/team.models';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { joinedMembers, payersSupported, splitCosts } from './team-helpers';

/**
 * Who paid what so far, and how to even it out. Each expense on the budget can name the member who
 * paid it; the amounts paid are then split equally between the people ticked here, and the page
 * lists who pays whom. The split is worked out on this device and isn't saved. No money moves
 * through Eventora.
 */
@Component({
  selector: 'ev-team-expenses',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, CountKeyPipe, MoneyPipe, PendingFeature, EmptyState, ErrorState, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card p-5 sm:p-6" aria-labelledby="ev-team-paid">
      <h2 id="ev-team-paid" class="text-lg font-bold text-ink">{{ 'team.expenses.title' | translate }}</h2>
      <p class="mt-1 max-w-xl text-sm text-ink-soft">{{ 'team.expenses.lead' | translate }}</p>

      @if (budget.isLoading() && !expenses()) {
        <div class="mt-4 flex flex-col gap-2" aria-busy="true">
          <div class="skeleton h-14 rounded-2xl"></div>
          <div class="skeleton h-14 rounded-2xl"></div>
        </div>
      } @else if (pending()) {
        <div class="mt-4"><ev-pending-feature icon="hand-coins" [heading]="'team.expenses.pendingTitle' | translate" /></div>
      } @else if (loadError(); as err) {
        <div class="mt-4"><ev-error-state [error]="err" (retry)="budget.reload()" /></div>
      } @else if (expenses(); as all) {
        @if (paid().length === 0) {
          <div class="mt-4">
            <ev-empty-state icon="wallet" [heading]="'team.expenses.emptyTitle' | translate" [body]="'team.expenses.emptyBody' | translate">
              <a class="btn btn-secondary btn-sm" [routerLink]="['/app/events', eventId(), 'budget']">
                <svg lucideIcon="wallet" [size]="16"></svg>
                {{ 'team.expenses.toBudget' | translate }}
              </a>
            </ev-empty-state>
          </div>
        } @else if (!supported()) {
          <div class="mt-4"><ev-pending-feature icon="hand-coins" [heading]="'team.expenses.pendingTitle' | translate" /></div>
        } @else {
          <!-- Who paid each expense -->
          <ul class="mt-4 flex flex-col divide-y divide-line rounded-3xl border border-line">
            @for (e of paid(); track e.id) {
              <li class="flex flex-wrap items-center gap-3 p-3 sm:p-4" [attr.data-expense]="e.id">
                <div class="min-w-0 flex-1">
                  <p class="truncate font-semibold text-ink">{{ e.title }}</p>
                  <p class="text-sm text-ink-soft">
                    {{ 'team.expenses.paidSoFar' | translate: { amount: (e.paidAmount | money) } }}
                    @if (e.categoryName) {
                      · {{ e.categoryName }}
                    }
                  </p>
                </div>
                @if (canEdit()) {
                  <label class="sr-only" [for]="'ev-payer-' + e.id">{{ 'team.expenses.payerOf' | translate: { title: e.title } }}</label>
                  <select
                    class="input h-10 w-full py-1 text-sm sm:w-56"
                    [id]="'ev-payer-' + e.id"
                    [disabled]="saving() === e.id"
                    (change)="setPayer(e, $any($event.target))"
                  >
                    <option value="" [selected]="!e.paidBy">{{ 'team.expenses.noPayer' | translate }}</option>
                    @for (m of joined(); track m.id) {
                      <option [value]="m.id" [selected]="e.paidBy?.memberId === m.id">{{ nameOf(m) }}</option>
                    }
                    @if (e.paidBy && !isJoined(e.paidBy.memberId)) {
                      <option [value]="e.paidBy.memberId" selected>{{ e.paidBy.name }}</option>
                    }
                  </select>
                } @else {
                  <span class="badge" [class]="e.paidBy ? 'bg-lavender text-brand-800' : 'bg-cream text-ink-soft ring-1 ring-line'">
                    {{ e.paidBy ? ('team.expenses.paidBy' | translate: { name: e.paidBy.name }) : ('team.expenses.noPayer' | translate) }}
                  </span>
                }
                @if (rowError()?.id === e.id) {
                  <div class="basis-full">
                    <ev-form-alert tone="danger">{{ rowError()!.error.i18nKey | translate: { fallback: rowError()!.error.message } }}</ev-form-alert>
                  </div>
                }
              </li>
            }
          </ul>
          @if (unpaidCount() > 0) {
            <p class="mt-2 text-xs text-ink-mute">{{ 'team.expenses.unpaidHidden' | evCountKey: unpaidCount() | translate: { count: unpaidCount() } }}</p>
          }

          <!-- Splitting it -->
          <fieldset class="mt-6">
            <legend class="font-bold text-ink">{{ 'team.expenses.splitBetween' | translate }}</legend>
            <div class="mt-2 flex flex-wrap gap-2">
              @for (m of joined(); track m.id) {
                <label class="chip cursor-pointer has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                  <input type="checkbox" class="size-4" [checked]="sharing().has(m.id)" (change)="toggleSharing(m.id)" />
                  {{ nameOf(m) }}
                </label>
              }
            </div>
            <p class="field-hint">{{ 'team.expenses.splitHint' | translate }}</p>
          </fieldset>

          @if (people().length < 2) {
            <p class="mt-4 text-sm text-ink-soft">{{ 'team.expenses.pickTwo' | translate }}</p>
          } @else {
            @let s = split();
            <div class="mt-4 overflow-x-auto rounded-3xl border border-line">
              <table class="w-full text-sm">
                <caption class="sr-only">{{ 'team.expenses.tableCaption' | translate }}</caption>
                <thead class="bg-cream/70 text-left text-xs text-ink-mute uppercase">
                  <tr>
                    <th scope="col" class="px-4 py-2 font-semibold">{{ 'team.expenses.person' | translate }}</th>
                    <th scope="col" class="px-4 py-2 text-right font-semibold">{{ 'team.expenses.paid' | translate }}</th>
                    <th scope="col" class="px-4 py-2 text-right font-semibold">{{ 'team.expenses.share' | translate }}</th>
                    <th scope="col" class="px-4 py-2 text-right font-semibold">{{ 'team.expenses.balance' | translate }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-line">
                  @for (m of s.members; track m.memberId) {
                    <tr>
                      <th scope="row" class="px-4 py-2 text-left font-semibold text-ink">{{ m.name }}</th>
                      <td class="px-4 py-2 text-right tabular-nums">{{ m.paid | money }}</td>
                      <td class="px-4 py-2 text-right tabular-nums">{{ m.share | money }}</td>
                      <td
                        class="px-4 py-2 text-right font-semibold tabular-nums"
                        [class.text-success]="m.balance > 0"
                        [class.text-danger]="m.balance < 0"
                      >
                        @if (m.balance > 0) {
                          {{ 'team.expenses.getsBack' | translate: { amount: (m.balance | money) } }}
                        } @else if (m.balance < 0) {
                          {{ 'team.expenses.owes' | translate: { amount: (-m.balance | money) } }}
                        } @else {
                          {{ 'team.expenses.even' | translate }}
                        }
                      </td>
                    </tr>
                  }
                </tbody>
                <tfoot class="border-t border-line bg-cream/40">
                  <tr>
                    <th scope="row" class="px-4 py-2 text-left font-semibold text-ink">{{ 'team.expenses.total' | translate }}</th>
                    <td class="px-4 py-2 text-right font-semibold tabular-nums">{{ s.total | money }}</td>
                    <td colspan="2"></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <h3 class="mt-5 font-bold text-ink">{{ 'team.expenses.settleTitle' | translate }}</h3>
            @if (s.transfers.length) {
              <ul class="mt-2 flex flex-col gap-2">
                @for (t of s.transfers; track t.fromId + '-' + t.toId) {
                  <li class="flex flex-wrap items-center gap-2 rounded-2xl bg-cream/70 px-4 py-3 text-sm">
                    <span class="font-semibold text-ink">{{ t.from }}</span>
                    <svg lucideIcon="arrow-right" [size]="16" class="text-ink-mute" aria-hidden="true"></svg>
                    <span class="font-semibold text-ink">{{ t.to }}</span>
                    <span class="ml-auto font-bold tabular-nums text-brand-700">{{ t.amount | money }}</span>
                    <span class="sr-only">{{ 'team.expenses.transfer' | translate: { from: t.from, to: t.to, amount: (t.amount | money) } }}</span>
                  </li>
                }
              </ul>
            } @else {
              <p class="mt-2 flex items-center gap-2 text-sm text-ink-soft">
                <svg lucideIcon="circle-check" [size]="16" class="text-success"></svg>
                {{ (s.total > 0 ? 'team.expenses.settled' : 'team.expenses.nothingToSplit') | translate }}
              </p>
            }
            @if (s.leftOut > 0) {
              <p class="mt-3 text-xs text-ink-mute">{{ 'team.expenses.leftOut' | translate: { amount: (s.leftOut | money) } }}</p>
            }
          }

          <p class="mt-5 flex items-start gap-2 text-xs text-ink-mute">
            <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
            {{ 'team.expenses.noMoney' | translate }}
          </p>
        }
      }
    </section>
  `,
})
export class TeamExpenses {
  private readonly budgetApi = inject(BudgetApi);
  private readonly shareApi = inject(ExpenseShareApi);
  private readonly notices = inject(NoticeService);
  private readonly translate = inject(TranslateService);

  readonly eventId = input.required<number>();
  readonly members = input<readonly EventMember[]>([]);

  protected readonly budget = rxResource({
    params: () => this.eventId(),
    stream: ({ params }) => this.budgetApi.get(params),
  });
  /** The budget's expenses, with the payers the server confirmed since. */
  protected readonly expenses = linkedSignal<SharedExpense[] | undefined>(() =>
    this.budget.hasValue() ? (this.budget.value().expenses as SharedExpense[]) : undefined,
  );
  protected readonly canEdit = computed(() => this.budget.hasValue() && this.budget.value().canEdit);
  private readonly error = computed<ApiError | null>(() => {
    const err = this.budget.error();
    return err ? toApiError(err) : null;
  });
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  protected readonly paid = computed(() => (this.expenses() ?? []).filter((e) => e.paidAmount > 0));
  protected readonly unpaidCount = computed(() => (this.expenses() ?? []).length - this.paid().length);
  protected readonly supported = computed(() => payersSupported(this.paid()));

  protected readonly joined = computed(() => joinedMembers(this.members()));
  /** Everyone who joined shares the costs until unticked; not saved. */
  protected readonly sharing = linkedSignal<Set<number>>(() => new Set(this.joined().map((m) => m.id)));
  protected readonly people = computed(() =>
    this.joined()
      .filter((m) => this.sharing().has(m.id))
      .map((m) => ({ id: m.id, name: this.nameOf(m) })),
  );
  protected readonly split = computed(() => splitCosts(this.paid(), this.people()));

  protected readonly saving = signal<number | null>(null);
  protected readonly rowError = signal<{ id: number; error: ApiError } | null>(null);

  protected nameOf(m: EventMember): string {
    return m.name ?? m.email ?? (this.translate.instant('team.members.someone') as string);
  }

  protected isJoined(memberId: number): boolean {
    return this.joined().some((m) => m.id === memberId);
  }

  protected toggleSharing(id: number): void {
    this.sharing.update((s) => {
      const next = new Set(s);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  protected setPayer(e: SharedExpense, select: HTMLSelectElement): void {
    const value = select.value;
    const memberId = value === '' ? null : Number(value);
    if (memberId !== null && !Number.isSafeInteger(memberId)) {
      return;
    }
    if ((e.paidBy?.memberId ?? null) === memberId) {
      return;
    }
    this.saving.set(e.id);
    this.rowError.set(null);
    this.shareApi
      .setPayer(this.eventId(), e.id, memberId)
      .pipe(finalize(() => this.saving.set(null)))
      .subscribe({
        next: (saved) => {
          this.expenses.update((list) => list?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)));
          this.notices.show({
            tone: 'success',
            key: saved.paidBy ? 'team.expenses.payerSaved' : 'team.expenses.payerCleared',
            params: { title: saved.title, name: saved.paidBy?.name ?? '' },
          });
        },
        error: (err: unknown) => {
          this.rowError.set({ id: e.id, error: toApiError(err) });
          // Put the select back to what is saved.
          select.value = e.paidBy ? String(e.paidBy.memberId) : '';
        },
      });
  }
}
