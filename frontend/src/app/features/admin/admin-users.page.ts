import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { ADMIN_PAGE_SIZE, AdminUser, ROLES, USER_STATUSES, UserStatus } from '../../core/api/admin.models';
import { Role } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { DemoBadge } from '../../shared/ui/demo-badge';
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
  USER_STATUS_TONES,
  parseChoiceParam,
  parseSearchParam,
} from './admin-ui';

const ROLE_TONES: Record<Role, string> = {
  CUSTOMER: 'bg-lavender text-brand-700',
  VENDOR: 'bg-cream text-ink-soft ring-1 ring-line',
  ADMIN: 'bg-warning-soft text-warning',
};

/**
 * Users (`/admin/users`): every account, filtered by role (`?role=`) and account status
 * (`?status=`), with a search (`?q=`) and pages (`?page=`). An admin can suspend an account (with
 * a reason) or reactivate it, but never their own.
 */
@Component({
  selector: 'ev-admin-users-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    DemoBadge,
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
    <ev-dashboard-heading [title]="'admin.users.title' | translate" [lead]="'admin.users.lead' | translate" />

    <div class="mt-6 flex flex-col gap-4">
      <ev-admin-filter param="role" [options]="roles" [value]="role()" keyPrefix="roles." labelKey="admin.users.roleFilter" />
      <ev-admin-filter
        param="status"
        [options]="statuses"
        [value]="status()"
        keyPrefix="admin.users.status."
        labelKey="admin.users.statusFilter"
      />
      <ev-admin-search fieldId="admin-user-search" labelKey="admin.users.search" [value]="query()" />
    </div>

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="users.reload()" /></div>
    } @else if (users.hasValue()) {
      @let page = users.value();
      @if (page.items.length === 0) {
        <div class="mt-6">
          <ev-empty-state icon="users" [heading]="emptyHeading() | translate" [body]="emptyBody() | translate" />
        </div>
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">
          {{ 'admin.users.count' | evCountKey: page.totalItems | translate: { count: page.totalItems } }}
        </p>
        <ul class="mt-3 flex flex-col gap-4">
          @for (u of page.items; track u.id) {
            @let self = isSelf(u);
            <li class="rounded-3xl border border-line bg-surface p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="flex flex-wrap items-center gap-2">
                    <span class="text-lg font-bold text-ink">{{ u.fullName }}</span>
                    <span class="badge" [class]="roleTones[u.role]">{{ 'roles.' + u.role | translate }}</span>
                    <span class="badge" [class]="statusTones[u.status]">{{ 'admin.users.status.' + u.status | translate }}</span>
                    @if (self) {
                      <span class="badge bg-lavender text-brand-700">{{ 'admin.users.you' | translate }}</span>
                    }
                    @if (u.demo) {
                      <ev-demo-badge />
                    }
                  </p>
                  <p class="mt-1 text-sm break-all text-ink-soft">{{ u.email }}@if (u.phone) { · {{ u.phone }} }</p>
                  <p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                    @if (u.city) {
                      <span class="inline-flex items-center gap-1.5"><svg lucideIcon="map-pin" [size]="15"></svg>{{ u.city }}</span>
                    }
                    @if (u.role === 'VENDOR' && u.businessName) {
                      <span class="inline-flex items-center gap-1.5">
                        <svg lucideIcon="store" [size]="15"></svg>
                        @if (u.vendorProfileId !== null) {
                          <a [routerLink]="['/admin/vendors', u.vendorProfileId]" class="font-semibold text-brand-700 hover:underline">
                            {{ 'admin.users.business' | translate: { name: u.businessName } }}
                          </a>
                        } @else {
                          {{ 'admin.users.business' | translate: { name: u.businessName } }}
                        }
                      </span>
                    }
                    @if (u.role !== 'ADMIN') {
                      <span class="inline-flex items-center gap-1.5">
                        <svg lucideIcon="ticket" [size]="15"></svg>
                        {{ (u.role === 'VENDOR' ? 'admin.users.bookingsReceived' : 'admin.users.bookingsMade') | evCountKey: u.bookingCount | translate: { count: u.bookingCount } }}
                      </span>
                    }
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="history" [size]="15"></svg>
                      @if (u.lastLoginAt) {
                        {{ 'admin.users.lastLogin' | translate: { when: (u.lastLoginAt | evDateTime: 'relative') } }}
                      } @else {
                        {{ 'admin.users.neverSignedIn' | translate }}
                      }
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <svg lucideIcon="calendar-days" [size]="15"></svg>
                      {{ 'admin.users.joined' | translate: { date: (u.createdAt | adminDay) } }}
                    </span>
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  @if (self) {
                    <p class="text-sm text-ink-mute">{{ 'admin.users.youNote' | translate }}</p>
                  } @else {
                    @let next = nextStatus(u);
                    <button
                      type="button"
                      class="btn btn-sm"
                      [class]="next === 'ACTIVE' ? 'btn-primary' : 'btn-secondary'"
                      [attr.aria-expanded]="openRow() === u.id"
                      [disabled]="runner.busy() !== null"
                      (click)="open(u)"
                    >
                      <svg [lucideIcon]="next === 'ACTIVE' ? 'undo-2' : 'ban'" [size]="16"></svg>
                      {{ 'admin.users.actions.' + next | translate }}
                    </button>
                  }
                </div>
              </div>
              @if (openRow() === u.id) {
                @let next = nextStatus(u);
                <div class="mt-4">
                  <ev-admin-confirm
                    [fieldId]="'user-reason-' + u.id"
                    [messageKey]="'admin.users.confirm.' + next"
                    [params]="{ name: u.fullName }"
                    [confirmKey]="'admin.users.actions.' + next"
                    [needsReason]="next === 'SUSPENDED'"
                    reasonLabelKey="admin.users.reasonLabel"
                    reasonHintKey="admin.users.reasonHint"
                    [danger]="next === 'SUSPENDED'"
                    [busy]="runner.busy() !== null"
                    (confirmed)="setStatus(u, next, $event)"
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
        <div class="skeleton h-28"></div>
        <div class="skeleton h-28"></div>
        <div class="skeleton h-28"></div>
      </div>
    }
  `,
})
export class AdminUsersPage {
  private readonly api = inject(AdminToolsApi);
  private readonly auth = inject(AuthService);
  private readonly notices = inject(NoticeService);

  /** Query parameters. */
  readonly roleParam = input<string | undefined>(undefined, { alias: 'role' });
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });
  readonly qParam = input<string | undefined>(undefined, { alias: 'q' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly roles = ROLES;
  protected readonly statuses = USER_STATUSES;
  protected readonly roleTones = ROLE_TONES;
  protected readonly statusTones = USER_STATUS_TONES;
  protected readonly runner = new ActionRunner();

  protected readonly role = computed(() => parseChoiceParam(this.roleParam(), ROLES));
  protected readonly status = computed(() => parseChoiceParam(this.statusParam(), USER_STATUSES));
  protected readonly query = computed(() => parseSearchParam(this.qParam()));
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);

  protected readonly users = rxResource({
    params: () => ({ role: this.role(), status: this.status(), q: this.query(), page: this.pageNumber() - 1 }),
    stream: ({ params }) => this.api.users({ ...params, size: ADMIN_PAGE_SIZE }),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.users.error();
    return err ? toApiError(err) : null;
  });

  protected readonly emptyHeading = computed(() =>
    this.query() ? 'admin.users.noMatches' : this.role() || this.status() ? 'admin.users.emptyFiltered' : 'admin.users.empty',
  );
  protected readonly emptyBody = computed(() =>
    this.query() ? 'admin.users.noMatchesBody' : this.role() || this.status() ? 'admin.users.emptyFilteredBody' : '',
  );

  /** The user whose suspend/reactivate panel is open. */
  protected readonly openRow = signal<number | null>(null);

  protected isSelf(u: AdminUser): boolean {
    return this.auth.user()?.id === u.id;
  }

  protected nextStatus(u: AdminUser): UserStatus {
    return u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  }

  protected open(u: AdminUser): void {
    this.runner.clear();
    this.openRow.set(this.openRow() === u.id ? null : u.id);
  }

  protected close(): void {
    this.runner.clear();
    this.openRow.set(null);
  }

  protected refresh(): void {
    this.close();
    this.users.reload();
  }

  protected setStatus(u: AdminUser, status: UserStatus, reason: string | null): void {
    this.runner.run(status, this.api.setUserStatus(u.id, { status, reason }), () => {
      this.notices.show({ tone: 'success', key: `admin.users.done.${status}`, params: { name: u.fullName } });
      this.openRow.set(null);
      this.users.reload();
    });
  }
}
