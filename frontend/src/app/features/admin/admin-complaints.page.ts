import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import {
  ADMIN_PAGE_SIZE,
  AdminComplaint,
  COMPLAINT_STATUSES,
  ComplaintAction,
  ComplaintStatus,
} from '../../core/api/admin.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { EmptyState } from '../../shared/ui/status-blocks';
import { ActionRunner } from '../bookings/booking-action';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';
import {
  AdminActionError,
  AdminConfirm,
  AdminDayPipe,
  AdminFilter,
  AdminLoadError,
  AdminPager,
  AdminSearch,
  COMPLAINT_TONES,
  parseChoiceParam,
  parseSearchParam,
} from './admin-ui';

/** The tabs: open complaints first (the default), the other statuses, then everything. */
export type ComplaintTab = ComplaintStatus | 'ALL';
export const COMPLAINT_TABS: readonly ComplaintTab[] = [...COMPLAINT_STATUSES, 'ALL'];

/** Resolving needs the resolution written down; the other steps only ask for a confirmation. */
export const COMPLAINT_ACTIONS_NEEDING_NOTE: ReadonlySet<ComplaintAction> = new Set(['RESOLVE']);

/**
 * Complaints from customers and vendors (`/admin/complaints`): open ones first, with tabs for the
 * other statuses (`?status=`) and pages (`?page=`). Take, resolve, close and reopen follow each
 * complaint's `actions` from the server; resolving needs the resolution.
 */
@Component({
  selector: 'ev-admin-complaints-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    EmptyState,
    DashboardHeading,
    AdminActionError,
    AdminConfirm,
    AdminDayPipe,
    AdminFilter,
    AdminLoadError,
    AdminPager,
    AdminSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.complaints.title' | translate" [lead]="'admin.complaints.lead' | translate" />

    <div class="mt-6 flex flex-col gap-4">
      <ev-admin-filter
        param="status"
        [options]="tabs"
        [value]="tab()"
        keyPrefix="admin.complaints.tabs."
        labelKey="admin.complaints.filter"
        [allowAll]="false"
      />
      <ev-admin-search
        fieldId="admin-complaint-search"
        labelKey="admin.complaints.search"
        hintKey="admin.complaints.searchHint"
        [value]="query()"
      />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="complaints.reload()" /></div>
    } @else if (complaints.hasValue()) {
      @let page = complaints.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state
            icon="inbox"
            [heading]="(query() ? 'admin.complaints.noMatches' : 'admin.complaints.empty.' + tab()) | translate"
            [body]="(query() ? 'admin.complaints.noMatchesBody' : '') | translate"
          />
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.complaints.count' | evCountKey: page.totalItems | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-4">
          @for (c of page.items; track c.id) {
            <li class="rounded-card border border-line bg-surface p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0 flex-1">
                  <p class="flex flex-wrap items-center gap-2">
                    <span class="text-lg font-medium text-ink">{{ c.subject }}</span>
                    <span class="badge" [class]="tones[c.status]">{{ 'admin.complaints.status.' + c.status | translate }}</span>
                  </p>
                  <p class="mt-1 whitespace-pre-line break-words text-sm text-ink">{{ c.description }}</p>
                  <p class="mt-2 text-sm text-ink-soft">
                    {{ 'admin.complaints.raisedBy' | translate: { name: c.raisedBy.fullName, role: ('roles.' + c.raisedBy.role | translate) } }}
                    · {{ c.raisedBy.email }}
                  </p>
                  <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                    @if (c.bookingRef) {
                      <span class="inline-flex items-center gap-1.5">
                        <svg lucideIcon="ticket" [size]="16"></svg>
                        <span class="font-mono">{{ c.bookingRef }}</span>
                      </span>
                    }
                    @if (c.vendorName) {
                      <span class="inline-flex items-center gap-1.5">
                        <svg lucideIcon="store" [size]="16"></svg>
                        @if (c.vendorSlug) {
                          <a [routerLink]="['/vendors', c.vendorSlug]" class="font-medium text-ink hover:text-brand-700 hover:underline">{{
                            c.vendorName
                          }}</a>
                        } @else {
                          {{ c.vendorName }}
                        }
                      </span>
                    }
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="user-round" [size]="16"></svg>
                      @if (c.assignedAdmin; as admin) {
                        {{ 'admin.complaints.assigned' | translate: { name: admin.fullName } }}
                      } @else {
                        {{ 'admin.complaints.unassigned' | translate }}
                      }
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="calendar-days" [size]="16"></svg>
                      {{ 'admin.complaints.raisedOn' | translate: { date: (c.createdAt | adminDay) } }}
                    </span>
                    @if (c.updatedAt !== c.createdAt) {
                      <span class="inline-flex items-center gap-1.5">
                        <svg lucideIcon="history" [size]="16"></svg>
                        {{ 'admin.complaints.updated' | translate: { when: (c.updatedAt | evDateTime: 'relative') } }}
                      </span>
                    }
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  @for (a of c.actions; track a) {
                    <button
                      type="button"
                      class="btn btn-sm"
                      [class]="a === 'TAKE' || a === 'RESOLVE' ? 'btn-primary' : 'btn-secondary'"
                      [attr.aria-expanded]="isOpen(c, a)"
                      [disabled]="runner.busy() !== null"
                      (click)="open(c, a)"
                    >
                      {{ 'admin.complaints.actions.' + a | translate }}
                    </button>
                  }
                </div>
              </div>

              @if (c.resolution) {
                <div class="mt-4 rounded-control bg-success-soft px-4 py-3 text-sm">
                  <p class="text-xs font-medium text-success">{{ 'admin.complaints.resolution' | translate }}</p>
                  <p class="mt-1 whitespace-pre-line break-words text-ink">{{ c.resolution }}</p>
                </div>
              }

              @if (openRow()?.id === c.id) {
                @let a = openRow()!.action;
                <div class="mt-4">
                  <ev-admin-confirm
                    [fieldId]="'complaint-note-' + c.id"
                    [messageKey]="'admin.complaints.confirm.' + a"
                    [params]="{ subject: c.subject }"
                    [confirmKey]="'admin.complaints.actions.' + a"
                    [needsReason]="needsNote(a)"
                    reasonLabelKey="admin.complaints.resolutionLabel"
                    reasonHintKey="admin.complaints.resolutionHint"
                    [danger]="false"
                    [busy]="runner.busy() !== null"
                    (confirmed)="act(c, a, $event)"
                    (cancelled)="close()"
                  />
                </div>
                @if (runner.error(); as err) {
                  <div class="mt-3"><ev-admin-action-error [error]="err" (refresh)="refresh()" /></div>
                }
              }
            </li>
          }
        </ul>
        <ev-admin-pager [page]="pageNumber()" [totalPages]="page.totalPages" />
      }
    } @else {
      <div class="mt-6 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.loading' | translate">
        <div class="skeleton h-36"></div>
        <div class="skeleton h-36"></div>
      </div>
    }
  `,
})
export class AdminComplaintsPage {
  private readonly api = inject(AdminToolsApi);
  private readonly notices = inject(NoticeService);

  /** Query parameters. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });
  readonly qParam = input<string | undefined>(undefined, { alias: 'q' });

  protected readonly tabs = COMPLAINT_TABS;
  protected readonly tones = COMPLAINT_TONES;
  protected readonly runner = new ActionRunner();

  protected readonly tab = computed<ComplaintTab>(() => parseChoiceParam(this.statusParam(), COMPLAINT_TABS) ?? 'OPEN');
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);
  protected readonly query = computed(() => parseSearchParam(this.qParam()));

  protected readonly complaints = rxResource({
    params: () => ({ tab: this.tab(), q: this.query(), page: this.pageNumber() - 1 }),
    stream: ({ params }) =>
      this.api.complaints({
        status: params.tab === 'ALL' ? undefined : params.tab,
        q: params.q,
        page: params.page,
        size: ADMIN_PAGE_SIZE,
      }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.complaints.error();
    return err ? toApiError(err) : null;
  });

  protected readonly openRow = signal<{ id: number; action: ComplaintAction } | null>(null);

  protected needsNote(action: ComplaintAction): boolean {
    return COMPLAINT_ACTIONS_NEEDING_NOTE.has(action);
  }

  protected isOpen(c: AdminComplaint, action: ComplaintAction): boolean {
    const row = this.openRow();
    return row?.id === c.id && row.action === action;
  }

  protected open(c: AdminComplaint, action: ComplaintAction): void {
    this.runner.clear();
    this.openRow.set(this.isOpen(c, action) ? null : { id: c.id, action });
  }

  protected close(): void {
    this.runner.clear();
    this.openRow.set(null);
  }

  protected refresh(): void {
    this.close();
    this.complaints.reload();
  }

  protected act(c: AdminComplaint, action: ComplaintAction, note: string | null): void {
    this.runner.run(action, this.api.actOnComplaint(c.id, { action, note }), () => {
      this.notices.show({ tone: 'success', key: `admin.complaints.done.${action}`, params: { subject: c.subject } });
      this.openRow.set(null);
      this.complaints.reload();
    });
  }
}
