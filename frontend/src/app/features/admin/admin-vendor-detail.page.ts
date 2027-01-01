import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminToolsApi } from '../../core/api/admin-api';
import { AdminActivity, AdminVendorDetail, VENDOR_ACTIONS_NEEDING_REASON, VendorAction } from '../../core/api/admin.models';
import { BOOKING_STATUSES, BookingStatus } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { ErrorState } from '../../shared/ui/status-blocks';
import { ActionRunner } from '../bookings/booking-action';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { displayHost, instagramLink, websiteUrl } from '../vendor-detail/vendor-links';
import { parseWholeParam } from '../vendors/vendor-filters';
import { AdminActionError, AdminConfirm, AdminDayPipe, VERIFICATION_TONES } from './admin-ui';
import { DANGEROUS_VENDOR_ACTIONS } from './admin-vendors.page';

/** A booking status and how many of this vendor's bookings are in it. */
interface StatusCount {
  status: BookingStatus;
  count: number;
}

/**
 * One vendor in full for an admin (`/admin/vendors/:id`): the whole profile, contact details,
 * bookings by status and the decision history, with the same approve / reject / suspend /
 * reinstate actions as the queue (following the server's `actions`).
 */
@Component({
  selector: 'ev-admin-vendor-detail-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    PricePipe,
    DemoBadge,
    ErrorState,
    DashboardHeading,
    AdminActionError,
    AdminConfirm,
    AdminDayPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/vendors" class="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
      <svg lucideIcon="arrow-left" [size]="16"></svg>
      {{ 'admin.vendorDetail.back' | translate }}
    </a>

    @if (vendorId() === null || notFound()) {
      <div
        role="status"
        class="mt-6 flex flex-col items-center gap-3 rounded-card border border-dashed border-edge bg-cream px-6 py-10 text-center"
      >
        <span class="grid size-10 place-items-center rounded-control bg-raised text-ink-soft" aria-hidden="true">
          <svg lucideIcon="circle-dashed" [size]="18"></svg>
        </span>
        <p class="font-display text-xl font-medium text-ink">{{ 'admin.vendorDetail.notFoundTitle' | translate }}</p>
        <p class="max-w-md text-sm text-ink-soft">{{ 'admin.vendorDetail.notFoundBody' | translate }}</p>
        <div class="mt-1 flex flex-wrap justify-center gap-2">
          @if (vendorId() !== null) {
            <button type="button" class="btn btn-secondary btn-sm" (click)="vendor.reload()">
              <svg lucideIcon="refresh-cw" [size]="16"></svg>
              {{ 'admin.notOnServer.check' | translate }}
            </button>
          }
          <a routerLink="/admin/vendors" class="btn btn-ghost btn-sm">{{ 'admin.vendorDetail.back' | translate }}</a>
        </div>
      </div>
    } @else if (loadError(); as err) {
      <div class="mt-6"><ev-error-state [error]="err" (retry)="vendor.reload()" /></div>
    } @else if (vendor.hasValue()) {
      @let v = vendor.value();
      <div class="mt-4">
        <ev-dashboard-heading [title]="v.businessName" [lead]="v.tagline ?? ''" />
      </div>

      <p class="mt-4 flex flex-wrap items-center gap-2">
        <span class="badge" [class]="tones[v.verificationStatus]">{{ 'status.' + v.verificationStatus | translate }}</span>
        @if (v.accountStatus === 'SUSPENDED') {
          <span class="badge bg-danger-soft text-danger">{{ 'admin.vendors.accountSuspended' | translate }}</span>
        }
        @if (v.featured) {
          <span class="badge bg-raised text-brand-700">{{ 'vendor.featured' | translate }}</span>
        }
        @if (v.demo) {
          <ev-demo-badge />
        }
      </p>
      <p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
        <span class="inline-flex items-center gap-1.5"><svg lucideIcon="map-pin" [size]="16"></svg>{{ v.city }}</span>
        <span class="inline-flex items-center gap-1.5">
          <svg lucideIcon="package" [size]="16"></svg>
          {{ 'admin.vendors.offer' | translate: { services: v.serviceCount, packages: v.packageCount } }}
        </span>
        <span class="inline-flex items-center gap-1.5">
          <svg lucideIcon="calendar-days" [size]="16"></svg>
          {{ 'admin.vendorDetail.joined' | translate: { date: (v.createdAt | adminDay) } }}
        </span>
        @if (v.verifiedAt) {
          <span class="inline-flex items-center gap-1.5">
            <svg lucideIcon="badge-check" [size]="16"></svg>
            {{ 'admin.vendorDetail.verifiedOn' | translate: { date: (v.verifiedAt | adminDay) } }}
          </span>
        }
      </p>

      <section class="card mt-6 p-5" aria-labelledby="vendor-decision-title">
        <h2 id="vendor-decision-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.actionsTitle' | translate }}</h2>
        @if (v.actions.length === 0) {
          <p class="mt-2 text-sm text-ink-soft">{{ 'admin.vendorDetail.noActions' | translate }}</p>
        } @else {
          <div class="mt-3 flex flex-wrap gap-2">
            @for (a of v.actions; track a) {
              <button
                type="button"
                class="btn btn-sm"
                [class]="a === 'APPROVE' || a === 'REINSTATE' ? 'btn-primary' : 'btn-secondary'"
                [attr.aria-expanded]="openAction() === a"
                [disabled]="runner.busy() !== null"
                (click)="open(a)"
              >
                {{ 'admin.vendors.actions.' + a | translate }}
              </button>
            }
          </div>
        }
        @if (openAction(); as a) {
          <div class="mt-4">
            <ev-admin-confirm
              fieldId="vendor-detail-reason"
              [messageKey]="'admin.vendors.confirm.' + a"
              [params]="{ name: v.businessName }"
              [confirmKey]="'admin.vendors.actions.' + a"
              [needsReason]="needsReason(a)"
              reasonLabelKey="admin.vendors.reasonLabel"
              reasonHintKey="admin.vendors.reasonHint"
              [danger]="dangerous(a)"
              [busy]="runner.busy() !== null"
              (confirmed)="decide(v, a, $event)"
              (cancelled)="close()"
            />
          </div>
          @if (runner.error(); as err) {
            <div class="mt-3"><ev-admin-action-error [error]="err" (refresh)="refresh()" /></div>
          }
        }
      </section>

      <div class="mt-6 grid gap-6 lg:grid-cols-3">
        <div class="flex flex-col gap-6 lg:col-span-2">
          <section class="card p-5" aria-labelledby="vendor-about-title">
            <h2 id="vendor-about-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.about' | translate }}</h2>
            <p class="mt-2 text-sm whitespace-pre-line text-ink-soft">
              {{ v.description || ('admin.vendorDetail.noDescription' | translate) }}
            </p>
          </section>

          <section class="card p-5" aria-labelledby="vendor-business-title">
            <h2 id="vendor-business-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.business' | translate }}</h2>
            <dl class="mt-3 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.primary' | translate }}</dt>
                <dd class="mt-1 font-medium text-ink">
                  @if (v.primaryCategory; as c) {
                    <span class="inline-flex items-center gap-1.5"><svg [lucideIcon]="c.icon" [size]="16"></svg>{{ 'cat.vendor.' + c.code | translate: { fallback: c.name } }}</span>
                  } @else {
                    {{ 'admin.vendorDetail.noValue' | translate }}
                  }
                </dd>
              </div>
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.startingPrice' | translate }}</dt>
                <dd class="mt-1 font-medium text-ink">
                  @if (v.startingPrice !== null) {
                    {{ v.startingPrice | price: v.startingPriceUnit }}
                  } @else {
                    {{ 'price.onRequest' | translate }}
                  }
                </dd>
              </div>
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.years' | translate }}</dt>
                <dd class="mt-1 font-medium text-ink">{{ v.yearsInBusiness ?? ('admin.vendorDetail.noValue' | translate) }}</dd>
              </div>
              <div class="sm:col-span-2">
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.categories' | translate }}</dt>
                <dd class="mt-2">
                  @if (v.categories.length > 0) {
                    <ul class="flex flex-wrap gap-2">
                      @for (c of v.categories; track c.code) {
                        <li class="badge bg-cream text-ink-soft ring-1 ring-line">
                          <svg [lucideIcon]="c.icon" [size]="16"></svg>
                          {{ 'cat.vendor.' + c.code | translate: { fallback: c.name } }}
                        </li>
                      }
                    </ul>
                  } @else {
                    <span class="text-ink-soft">{{ 'admin.vendorDetail.noValue' | translate }}</span>
                  }
                </dd>
              </div>
              <div class="sm:col-span-2">
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.areas' | translate }}</dt>
                <dd class="mt-2">
                  @if (v.serviceAreas.length > 0) {
                    <ul class="flex flex-wrap gap-2">
                      @for (area of v.serviceAreas; track area) {
                        <li class="badge bg-cream text-ink-soft ring-1 ring-line">{{ area }}</li>
                      }
                    </ul>
                  } @else {
                    <span class="text-ink-soft">{{ 'admin.vendorDetail.noAreas' | translate }}</span>
                  }
                </dd>
              </div>
              <div class="sm:col-span-2">
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.policy' | translate }}</dt>
                <dd class="mt-1 whitespace-pre-line text-ink-soft">
                  {{ v.cancellationPolicy || ('admin.vendorDetail.noPolicy' | translate) }}
                </dd>
              </div>
            </dl>
          </section>

          <section class="card p-5" aria-labelledby="vendor-history-title">
            <h2 id="vendor-history-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.history' | translate }}</h2>
            @if (v.history.length === 0) {
              <p class="mt-2 text-sm text-ink-soft">{{ 'admin.vendorDetail.noHistory' | translate }}</p>
            } @else {
              <ol class="mt-3 flex flex-col gap-4 border-l-2 border-line pl-5">
                @for (h of v.history; track h.id) {
                  <li class="relative">
                    <span class="absolute top-1.5 -left-[27px] size-3 rounded-full bg-brand-700 ring-4 ring-surface" aria-hidden="true"></span>
                    <p class="font-medium text-ink">
                      {{ 'admin.vendorDetail.historyActions.' + h.action | translate: { fallback: h.action } }}
                    </p>
                    <p class="text-xs text-ink-mute">
                      {{
                        'admin.vendorDetail.historyBy'
                          | translate
                            : {
                                name: h.admin?.fullName ?? ('admin.vendorDetail.unknownAdmin' | translate),
                                when: (h.createdAt | evDateTime),
                              }
                      }}
                    </p>
                    @if (reasonOf(h); as reason) {
                      <p class="mt-1 text-sm text-ink-soft">{{ 'admin.vendorDetail.historyReason' | translate: { reason: reason } }}</p>
                    }
                  </li>
                }
              </ol>
            }
          </section>
        </div>

        <div class="flex flex-col gap-6">
          <section class="card p-5" aria-labelledby="vendor-contact-title">
            <h2 id="vendor-contact-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.contact' | translate }}</h2>
            <dl class="mt-3 flex flex-col gap-3 text-sm">
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.owner' | translate }}</dt>
                <dd class="font-medium text-ink">{{ v.ownerName }}</dd>
              </div>
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.email' | translate }}</dt>
                <dd class="break-all">
                  <a [href]="'mailto:' + v.email" class="font-medium text-brand-700 hover:underline">{{ v.email }}</a>
                </dd>
              </div>
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.phone' | translate }}</dt>
                <dd>
                  @if (v.phone) {
                    <a [href]="'tel:' + phoneHref(v.phone)" class="font-medium text-brand-700 hover:underline">{{ v.phone }}</a>
                  } @else {
                    <span class="text-ink-soft">{{ 'admin.vendorDetail.noValue' | translate }}</span>
                  }
                </dd>
              </div>
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.address' | translate }}</dt>
                <dd class="text-ink-soft">{{ v.address || ('admin.vendorDetail.noValue' | translate) }}</dd>
              </div>
              <div>
                <dt class="text-ink-mute">{{ 'admin.vendorDetail.city' | translate }}</dt>
                <dd class="text-ink-soft">{{ v.city }}</dd>
              </div>
            </dl>
          </section>

          <section class="card p-5" aria-labelledby="vendor-links-title">
            <h2 id="vendor-links-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.links' | translate }}</h2>
            @let site = website(v);
            @let ig = instagram(v);
            @if (site || ig) {
              <ul class="mt-3 flex flex-col gap-2 text-sm font-medium">
                @if (site) {
                  <li>
                    <a
                      [href]="site"
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      class="inline-flex items-center gap-1.5 text-brand-700 hover:underline"
                    >
                      {{ 'admin.vendorDetail.website' | translate }}: {{ host(site) }}
                      <svg lucideIcon="external-link" [size]="16"></svg>
                      <span class="sr-only">{{ 'common.newTab' | translate }}</span>
                    </a>
                  </li>
                }
                @if (ig) {
                  <li>
                    <a
                      [href]="ig.href"
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      class="inline-flex items-center gap-1.5 text-brand-700 hover:underline"
                    >
                      {{ 'admin.vendorDetail.instagram' | translate }}: {{ ig.handle }}
                      <svg lucideIcon="external-link" [size]="16"></svg>
                      <span class="sr-only">{{ 'common.newTab' | translate }}</span>
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <p class="mt-2 text-sm text-ink-soft">{{ 'admin.vendorDetail.noLinks' | translate }}</p>
            }
          </section>

          <section class="card p-5" aria-labelledby="vendor-rating-title">
            <h2 id="vendor-rating-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.rating' | translate }}</h2>
            <p class="mt-2 flex items-center gap-1.5 text-sm text-ink-soft">
              <svg lucideIcon="star" [size]="16"></svg>
              @if (v.ratingAvg !== null && v.reviewCount > 0) {
                {{ 'admin.vendorDetail.ratingValue' | evCountKey: v.reviewCount | translate: { rating: rating(v.ratingAvg), count: v.reviewCount } }}
              } @else {
                {{ 'vendor.noReviews' | translate }}
              }
            </p>
          </section>

          <section class="card p-5" aria-labelledby="vendor-bookings-title">
            <h2 id="vendor-bookings-title" class="text-lg font-medium text-ink">{{ 'admin.vendorDetail.bookings' | translate }}</h2>
            @let counts = bookingCounts(v);
            @if (counts.length === 0) {
              <p class="mt-2 text-sm text-ink-soft">{{ 'admin.vendorDetail.noBookings' | translate }}</p>
            } @else {
              <dl class="mt-3 flex flex-col gap-2 text-sm">
                @for (c of counts; track c.status) {
                  <div class="flex items-center justify-between gap-3">
                    <dt class="text-ink-soft">{{ 'bookings.status.' + c.status | translate }}</dt>
                    <dd class="font-medium text-ink tabular-nums">{{ c.count }}</dd>
                  </div>
                }
              </dl>
            }
          </section>
        </div>
      </div>
    } @else {
      <div class="mt-6 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.vendorDetail.loading' | translate">
        <div class="skeleton h-24"></div>
        <div class="skeleton h-40"></div>
        <div class="skeleton h-64"></div>
      </div>
    }
  `,
})
export class AdminVendorDetailPage {
  private readonly api = inject(AdminToolsApi);
  private readonly notices = inject(NoticeService);

  /** Route parameter. */
  readonly id = input<string | undefined>(undefined);

  protected readonly tones = VERIFICATION_TONES;
  protected readonly runner = new ActionRunner();

  /** The vendor profile id, or null when the address doesn't hold a usable id. */
  protected readonly vendorId = computed(() => parseWholeParam(this.id(), 1, Number.MAX_SAFE_INTEGER) ?? null);

  protected readonly vendor = rxResource({
    params: () => this.vendorId() ?? undefined,
    stream: ({ params }) => this.api.vendor(params),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.vendor.error();
    return err ? toApiError(err) : null;
  });
  /** A 404 can mean a missing vendor or a server without this API; the page says both. */
  protected readonly notFound = computed(() => this.loadError()?.status === 404);

  protected readonly openAction = signal<VendorAction | null>(null);

  protected needsReason(action: VendorAction): boolean {
    return VENDOR_ACTIONS_NEEDING_REASON.has(action);
  }

  protected dangerous(action: VendorAction): boolean {
    return DANGEROUS_VENDOR_ACTIONS.has(action);
  }

  protected website(v: AdminVendorDetail): string | null {
    return websiteUrl(v.website);
  }

  protected instagram(v: AdminVendorDetail): { href: string; handle: string } | null {
    return instagramLink(v.instagram);
  }

  protected host(href: string): string {
    return displayHost(href);
  }

  protected phoneHref(phone: string): string {
    return phone.replace(/[^+0-9]/g, '');
  }

  protected rating(value: number): string {
    return (Math.round(value * 10) / 10).toFixed(1);
  }

  protected bookingCounts(v: AdminVendorDetail): StatusCount[] {
    return BOOKING_STATUSES.map((status) => ({ status, count: v.bookingsByStatus[status] ?? 0 })).filter((c) => c.count > 0);
  }

  /** The reason an admin gave, when the log entry has one. */
  protected reasonOf(h: AdminActivity): string | null {
    const reason = h.details?.['reason'];
    return typeof reason === 'string' && reason.trim() ? reason : null;
  }

  protected open(action: VendorAction): void {
    this.runner.clear();
    this.openAction.set(this.openAction() === action ? null : action);
  }

  protected close(): void {
    this.runner.clear();
    this.openAction.set(null);
  }

  protected refresh(): void {
    this.close();
    this.vendor.reload();
  }

  protected decide(v: AdminVendorDetail, action: VendorAction, reason: string | null): void {
    this.runner.run(action, this.api.decideVendor(v.id, action, { reason }), () => {
      this.notices.show({ tone: 'success', key: `admin.vendors.done.${action}`, params: { name: v.businessName } });
      this.openAction.set(null);
      this.vendor.reload();
    });
  }
}
