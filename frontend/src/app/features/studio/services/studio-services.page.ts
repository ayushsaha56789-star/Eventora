import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { VendorDashboard } from '../../../core/api/api.models';
import { ApiError, isEndpointPending, toApiError } from '../../../core/api/api-error';
import { VendorApi } from '../../../core/api/eventora-api';
import { OfferingApi } from '../../../core/api/studio-api';
import { MyPackage, MyService, SERVICE_LIMITS } from '../../../core/api/studio.models';
import { NoticeService } from '../../../core/notice/notice.service';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { PendingFeature } from '../../../shared/ui/pending-feature';
import { EmptyState, ErrorState } from '../../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner } from '../../bookings/booking-action';
import { DashboardHeading } from '../../dashboard/dashboard-heading';
import { ActiveSwitch } from './active-switch';
import { DeleteConfirm } from './delete-confirm';
import { PackageForm } from './package-form';
import { PackageTile } from './package-tile';
import { ServiceForm } from './service-form';
import {
  ownCategories,
  packageCounts,
  packageRequestOf,
  serviceRequestOf,
  withPackage,
  withService,
  withoutPackage,
  withoutService,
} from './services-helpers';

/** The one panel open at a time: a form, or an "Are you sure?" row. */
export type ServicesPanel =
  | { kind: 'new-service' }
  | { kind: 'edit-service'; id: number }
  | { kind: 'delete-service'; id: number }
  | { kind: 'new-package'; serviceId: number }
  | { kind: 'edit-package'; id: number }
  | { kind: 'delete-package'; id: number };

/** What the page can show: the editor (live), the read-only fallback (pending), or neither yet. */
export type ServicesView = 'loading' | 'error' | 'live' | 'pending';

/** The "Good to know" panel: how packages, bookings and the public profile fit together. */
const TIPS: readonly { key: string; icon: string }[] = [
  { key: 'snapshot', icon: 'history' },
  { key: 'startingPrice', icon: 'badge-indian-rupee' },
  { key: 'pause', icon: 'circle-pause' },
  { key: 'limits', icon: 'layout-grid' },
];

/**
 * The vendor's services and the packages inside them (`/vendor/services`).
 * Live: add, edit, pause and delete, each saved by the server before the page shows it.
 * Until the server has the Phase 5 endpoints: the active packages customers see on the public
 * profile today, read-only, with a note that editing arrives with the next server update.
 */
@Component({
  selector: 'ev-studio-services-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    PricePipe,
    DemoBadge,
    PendingFeature,
    ErrorState,
    EmptyState,
    ActionErrorAlert,
    DashboardHeading,
    ActiveSwitch,
    DeleteConfirm,
    PackageForm,
    PackageTile,
    ServiceForm,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './studio-services.page.html',
})
export class StudioServicesPage {
  private readonly offerings = inject(OfferingApi);
  private readonly vendors = inject(VendorApi);
  private readonly notices = inject(NoticeService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly limits = SERVICE_LIMITS;
  protected readonly tips = TIPS;

  protected readonly list = rxResource({ stream: () => this.offerings.list() });
  private readonly dashboardRes = rxResource({ stream: () => this.vendors.myDashboard() });

  /** The last dashboard that loaded: a failed refresh keeps it rather than blanking the page. */
  protected readonly dashboard = linkedSignal<VendorDashboard | undefined, VendorDashboard | null>({
    source: () => (this.dashboardRes.hasValue() ? this.dashboardRes.value() : undefined),
    computation: (next, previous) => next ?? previous?.value ?? null,
  });

  /** The services as the server last returned them (the list, then each saved change). */
  protected readonly services = linkedSignal<MyService[]>(() => (this.list.hasValue() ? this.list.value() : []));

  private readonly listError = computed(() => {
    const err = this.list.error();
    return err ? toApiError(err) : null;
  });
  protected readonly listPending = computed(() => isEndpointPending(this.listError()));

  /** A real failure (not "not live yet") that leaves nothing useful to show. */
  protected readonly loadError = computed<ApiError | null>(() => {
    const listErr = this.listError();
    if (listErr && !isEndpointPending(listErr)) {
      return listErr;
    }
    const dashErr = this.dashboardRes.error();
    return dashErr && !this.dashboard() ? toApiError(dashErr) : null;
  });

  protected readonly view = computed<ServicesView>(() => {
    if (this.loadError()) {
      return 'error';
    }
    if (!this.dashboard()) {
      return 'loading';
    }
    if (this.listPending()) {
      return 'pending';
    }
    return this.list.hasValue() ? 'live' : 'loading';
  });

  protected readonly categories = computed(() => ownCategories(this.dashboard()));
  protected readonly counts = computed(() => packageCounts(this.services()));
  protected readonly servicesFull = computed(() => this.services().length >= SERVICE_LIMITS.services);
  protected readonly publicProfile = computed(() => {
    const d = this.dashboard();
    return d && d.verificationStatus === 'APPROVED' ? d.slug : null;
  });

  /** Read-only fallback: what customers see today (active packages only), while editing isn't live. */
  protected readonly publicDetail = rxResource({
    params: () => (this.listPending() ? (this.publicProfile() ?? undefined) : undefined),
    stream: ({ params }) => this.vendors.detail(params),
  });
  protected readonly publicError = computed(() => {
    const err = this.publicDetail.error();
    return err ? toApiError(err) : null;
  });

  protected readonly panel = signal<ServicesPanel | null>(null);
  /** Row actions (pause, resume, delete) run one at a time. */
  protected readonly runner = new ActionRunner();
  /** Which item the last row action was for (`svc-3`, `pkg-31`), so its error shows next to it. */
  private readonly target = signal<string | null>(null);

  // ---- Reading state in the template ----

  protected isPanel(kind: ServicesPanel['kind'], id?: number): boolean {
    const p = this.panel();
    if (!p || p.kind !== kind) {
      return false;
    }
    if (id === undefined) {
      return true;
    }
    if ('id' in p) {
      return p.id === id;
    }
    return 'serviceId' in p && p.serviceId === id;
  }

  protected rowError(target: string): ApiError | null {
    return this.target() === target ? this.runner.error() : null;
  }

  protected isPending(error: ApiError | null): boolean {
    return isEndpointPending(error);
  }

  protected packagesFull(service: MyService): boolean {
    return service.packages.length >= SERVICE_LIMITS.packagesPerService;
  }

  protected serviceDeleteQuestion(service: MyService): string {
    return service.packages.length > 0
      ? this.translate.instant('studioServices.delete.serviceWithPackages', { title: service.title, count: service.packages.length })
      : this.translate.instant('studioServices.delete.service', { title: service.title });
  }

  protected packageDeleteQuestion(pkg: MyPackage): string {
    return this.translate.instant('studioServices.delete.package', { name: pkg.name });
  }

  // ---- Loading ----

  protected retry(): void {
    if (this.list.error()) {
      this.list.reload();
    }
    if (this.dashboardRes.error()) {
      this.dashboardRes.reload();
    }
  }

  /** The list again from the server, for "Refresh" after a stale answer. */
  protected reloadAll(): void {
    this.panel.set(null);
    this.runner.clear();
    this.list.reload();
    this.dashboardRes.reload();
  }

  // ---- Panels ----

  protected open(panel: ServicesPanel, focus?: string): void {
    this.runner.clear();
    this.target.set(null);
    this.panel.set(panel);
    if (focus) {
      this.focus(focus);
    }
  }

  protected close(focus: string): void {
    this.panel.set(null);
    this.focus(focus);
  }

  protected openNewService(): void {
    this.open({ kind: 'new-service' });
  }

  protected openEditService(service: MyService): void {
    this.open({ kind: 'edit-service', id: service.id });
  }

  protected openNewPackage(service: MyService): void {
    this.open({ kind: 'new-package', serviceId: service.id });
  }

  protected openEditPackage(pkg: MyPackage): void {
    this.open({ kind: 'edit-package', id: pkg.id });
  }

  protected askDeleteService(service: MyService): void {
    this.open({ kind: 'delete-service', id: service.id }, `#svc-${service.id}-confirm`);
  }

  protected askDeletePackage(pkg: MyPackage): void {
    this.open({ kind: 'delete-package', id: pkg.id }, `#pkg-${pkg.id}-confirm`);
  }

  // ---- Saved by a form ----

  protected serviceSaved(saved: MyService): void {
    this.services.update((list) => withService(list, saved));
    this.panel.set(null);
    this.changed();
    this.focus(`#svc-${saved.id}-title`);
  }

  protected packageSaved(serviceId: number, saved: MyPackage): void {
    this.services.update((list) => withPackage(list, serviceId, saved));
    this.panel.set(null);
    this.changed();
    this.focus(`#pkg-${saved.id}-name`);
  }

  // ---- Row actions ----

  protected setServiceActive(service: MyService, active: boolean, closePanel = false): void {
    this.target.set(`svc-${service.id}`);
    this.runner.run(
      `svc-${service.id}:toggle`,
      this.offerings.updateService(service.id, serviceRequestOf(service, { active })),
      (saved) => {
        this.services.update((list) => withService(list, saved));
        this.notices.show({
          tone: 'success',
          key: saved.active ? 'studioServices.notice.serviceLive' : 'studioServices.notice.servicePaused',
          params: { title: saved.title },
        });
        this.changed();
        if (closePanel) {
          this.close(`#svc-${saved.id}-title`);
        }
      },
    );
  }

  protected setPackageActive(service: MyService, pkg: MyPackage, active: boolean, closePanel = false): void {
    this.target.set(`pkg-${pkg.id}`);
    this.runner.run(
      `pkg-${pkg.id}:toggle`,
      this.offerings.updatePackage(pkg.id, packageRequestOf(service.id, pkg, { active })),
      (saved) => {
        this.services.update((list) => withPackage(list, service.id, saved));
        this.notices.show({
          tone: 'success',
          key: saved.active ? 'studioServices.notice.packageLive' : 'studioServices.notice.packagePaused',
          params: { name: saved.name },
        });
        this.changed();
        if (closePanel) {
          this.close(`#pkg-${saved.id}-name`);
        }
      },
    );
  }

  protected deleteService(service: MyService): void {
    this.target.set(`svc-${service.id}`);
    this.runner.run(`svc-${service.id}:delete`, this.offerings.deleteService(service.id), () => {
      this.services.update((list) => withoutService(list, service.id));
      this.notices.show({ tone: 'success', key: 'studioServices.notice.serviceDeleted', params: { title: service.title } });
      this.changed();
      this.close('#svc-add');
    });
  }

  protected deletePackage(service: MyService, pkg: MyPackage): void {
    this.target.set(`pkg-${pkg.id}`);
    this.runner.run(`pkg-${pkg.id}:delete`, this.offerings.deletePackage(pkg.id), () => {
      this.services.update((list) => withoutPackage(list, pkg.id));
      this.notices.show({ tone: 'success', key: 'studioServices.notice.packageDeleted', params: { name: pkg.name } });
      this.changed();
      this.close(`#svc-${service.id}-add-pkg`);
    });
  }

  /** After any saved change: the server works out the starting price again, so fetch it. */
  private changed(): void {
    this.dashboardRes.reload();
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
