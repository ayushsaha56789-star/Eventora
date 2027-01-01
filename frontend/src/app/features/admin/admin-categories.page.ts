import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, map } from 'rxjs';
import { AdminToolsApi } from '../../core/api/admin-api';
import { CategoryKind } from '../../core/api/admin.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CountKeyPipe } from '../../core/i18n/count-key';
import { NoticeService } from '../../core/notice/notice.service';
import { EmptyState } from '../../shared/ui/status-blocks';
import { ActionRunner } from '../bookings/booking-action';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { AdminCategory, AdminCategoryForm } from './admin-categories-form';
import { AdminActionError, AdminConfirm, AdminFilter, AdminLoadError, parseChoiceParam } from './admin-ui';

export const CATEGORY_KINDS: readonly CategoryKind[] = ['events', 'vendors'];

/** The list as loaded, with the tab it belongs to so a quick tab switch never mixes them up. */
interface CategoryList {
  kind: CategoryKind;
  items: AdminCategory[];
}

/** Lists order: the admin's "order in lists", then name. */
export function sortCategories<T extends AdminCategory>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/**
 * Categories (`/admin/categories`): the event types customers plan (`?kind=events`, the default)
 * and the services vendors offer (`?kind=vendors`). An admin can add, edit and switch them off;
 * one can be deleted only while nothing uses it.
 */
@Component({
  selector: 'ev-admin-categories-page',
  imports: [
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EmptyState,
    DashboardHeading,
    AdminActionError,
    AdminCategoryForm,
    AdminConfirm,
    AdminFilter,
    AdminLoadError,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'admin.categories.title' | translate" [lead]="'admin.categories.lead' | translate" />

    <div class="mt-6 flex flex-wrap items-center justify-between gap-4">
      <ev-admin-filter
        param="kind"
        [options]="kinds"
        [value]="kind()"
        keyPrefix="admin.categories.tabs."
        labelKey="admin.categories.tabsLabel"
        [allowAll]="false"
      />
      @if (categories.hasValue() && editing() !== 'new') {
        <button type="button" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null" (click)="startNew()">
          <svg lucideIcon="plus" [size]="16"></svg>
          {{ 'admin.categories.add.' + kind() | translate }}
        </button>
      }
    </div>

    @if (editing() === 'new' && categories.hasValue()) {
      <section class="card mt-6 p-5">
        <ev-admin-category-form
          [kind]="kind()"
          [nextSortOrder]="nextSortOrder()"
          (saved)="saved($event, true)"
          (cancelled)="closeForm()"
          (refresh)="refresh()"
        />
      </section>
    }

    @if (loadError(); as err) {
      <div class="mt-6"><ev-admin-load-error [error]="err" (retry)="categories.reload()" /></div>
    } @else if (categories.hasValue()) {
      @let list = categories.value();
      @if (list.items.length === 0) {
        @if (editing() !== 'new') {
          <div class="mt-6">
            <ev-empty-state
              icon="layout-grid"
              [heading]="'admin.categories.empty.' + list.kind | translate"
              [body]="'admin.categories.emptyBody' | translate"
            />
          </div>
        }
      } @else {
        <p class="mt-6 text-sm text-ink-soft" aria-live="polite">{{ 'admin.categories.count' | evCountKey: list.items.length | translate: { count: list.items.length } }}</p>
        <ul class="mt-3 flex flex-col gap-4">
          @for (c of list.items; track c.id) {
            <li class="rounded-card border border-line bg-surface p-5" [class.opacity-80]="!c.active">
              @if (editing() === c.id) {
                <ev-admin-category-form
                  [kind]="list.kind"
                  [category]="c"
                  (saved)="saved($event, false)"
                  (cancelled)="closeForm()"
                  (refresh)="refresh()"
                />
              } @else {
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="flex min-w-0 items-start gap-3">
                    <span class="grid size-10 shrink-0 place-items-center rounded-control bg-raised text-ink-soft" aria-hidden="true">
                      <svg [lucideIcon]="c.icon" [size]="18"></svg>
                    </span>
                    <div class="min-w-0">
                      <p class="flex flex-wrap items-center gap-2">
                        <span class="text-lg font-medium text-ink">{{ c.name }}</span>
                        <span class="badge" [class]="c.active ? 'bg-success-soft text-success' : 'bg-cream text-ink-mute ring-1 ring-line'">
                          {{ (c.active ? 'admin.categories.on' : 'admin.categories.off') | translate }}
                        </span>
                        @if (trendingOf(c)) {
                          <span class="badge bg-warning-soft text-warning">{{ 'admin.categories.trending' | translate }}</span>
                        }
                      </p>
                      <p class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
                        <span class="font-mono">{{ 'admin.categories.code' | translate: { code: c.code } }}</span>
                        @if (groupOf(c); as g) {
                          <span>{{ 'groups.' + g | translate }}</span>
                        }
                        <span>{{ 'admin.categories.order' | translate: { order: c.sortOrder } }}</span>
                        <span>{{ 'admin.categories.usage.' + list.kind | evCountKey: c.usage | translate: { count: c.usage } }}</span>
                      </p>
                      @if (c.description) {
                        <p class="mt-2 text-sm text-ink-soft">{{ c.description }}</p>
                      }
                    </div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <button type="button" class="btn btn-secondary btn-sm" [disabled]="runner.busy() !== null" (click)="startEdit(c)">
                      <svg lucideIcon="pencil" [size]="16"></svg>
                      {{ 'admin.categories.edit' | translate }}
                    </button>
                    @if (c.usage === 0) {
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm"
                        [attr.aria-expanded]="deleting() === c.id"
                        [disabled]="runner.busy() !== null"
                        (click)="toggleDelete(c)"
                      >
                        <svg lucideIcon="trash-2" [size]="16"></svg>
                        {{ 'admin.categories.delete' | translate }}
                      </button>
                    }
                  </div>
                </div>
                @if (c.usage > 0) {
                  <p class="mt-3 text-sm text-ink-mute">{{ 'admin.categories.inUse' | translate }}</p>
                }
                @if (deleting() === c.id) {
                  @if (c.usage === 0) {
                    <div class="mt-4">
                      <ev-admin-confirm
                        [fieldId]="'category-delete-' + c.id"
                        messageKey="admin.categories.confirmDelete"
                        [params]="{ name: c.name }"
                        confirmKey="admin.categories.delete"
                        [danger]="true"
                        [busy]="runner.busy() !== null"
                        (confirmed)="remove(list.kind, c)"
                        (cancelled)="closeDelete()"
                      />
                    </div>
                  }
                  @if (runner.error(); as err) {
                    <div class="mt-3"><ev-admin-action-error [error]="err" (refresh)="refresh()" /></div>
                  }
                }
              }
            </li>
          }
        </ul>
      }
    } @else {
      <div class="mt-6 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.loading' | translate">
        <div class="skeleton h-24"></div>
        <div class="skeleton h-24"></div>
        <div class="skeleton h-24"></div>
      </div>
    }
  `,
})
export class AdminCategoriesPage {
  private readonly api = inject(AdminToolsApi);
  private readonly notices = inject(NoticeService);

  /** Query parameter. */
  readonly kindParam = input<string | undefined>(undefined, { alias: 'kind' });

  protected readonly kinds = CATEGORY_KINDS;
  protected readonly runner = new ActionRunner();

  protected readonly kind = computed<CategoryKind>(() => parseChoiceParam(this.kindParam(), CATEGORY_KINDS) ?? 'events');

  protected readonly categories = rxResource({
    params: () => this.kind(),
    stream: ({ params: kind }) => {
      const call: Observable<AdminCategory[]> = kind === 'events' ? this.api.eventCategories() : this.api.vendorCategories();
      return call.pipe(map((items): CategoryList => ({ kind, items: sortCategories(items) })));
    },
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.categories.error();
    return err ? toApiError(err) : null;
  });

  /** The open form: 'new', a category id, or nothing. A tab switch closes it. */
  protected readonly editing = linkedSignal<CategoryKind, 'new' | number | null>({ source: this.kind, computation: () => null });
  /** The category whose delete confirmation is open. */
  protected readonly deleting = linkedSignal<CategoryKind, number | null>({ source: this.kind, computation: () => null });

  /** A new category goes to the end of the list unless the admin picks another place. */
  protected readonly nextSortOrder = computed(() => {
    const items = this.categories.hasValue() ? this.categories.value().items : [];
    const last = items.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    return items.length === 0 ? 10 : Math.min(last + 10, 999);
  });

  protected groupOf(c: AdminCategory): string | null {
    return 'groupCode' in c ? c.groupCode : null;
  }

  protected trendingOf(c: AdminCategory): boolean {
    return 'trending' in c && c.trending;
  }

  protected startNew(): void {
    this.closeDelete();
    this.editing.set('new');
  }

  protected startEdit(c: AdminCategory): void {
    this.closeDelete();
    this.editing.set(c.id);
  }

  protected closeForm(): void {
    this.editing.set(null);
  }

  protected toggleDelete(c: AdminCategory): void {
    this.runner.clear();
    this.editing.set(null);
    this.deleting.set(this.deleting() === c.id ? null : c.id);
  }

  protected closeDelete(): void {
    this.runner.clear();
    this.deleting.set(null);
  }

  protected refresh(): void {
    this.closeDelete();
    this.editing.set(null);
    this.categories.reload();
  }

  protected saved(c: AdminCategory, created: boolean): void {
    this.notices.show({ tone: 'success', key: created ? 'admin.categories.created' : 'admin.categories.updated', params: { name: c.name } });
    this.editing.set(null);
    this.categories.reload();
  }

  protected remove(kind: CategoryKind, c: AdminCategory): void {
    const call = kind === 'events' ? this.api.deleteEventCategory(c.id) : this.api.deleteVendorCategory(c.id);
    this.runner.run(
      'delete',
      call,
      () => {
        this.notices.show({ tone: 'success', key: 'admin.categories.deleted', params: { name: c.name } });
        this.deleting.set(null);
        this.categories.reload();
      },
      (error) => {
        // Something started using it since the list loaded: show the new usage, keep the message.
        if (error.code === 'CATEGORY_IN_USE') {
          this.categories.reload();
        }
      },
    );
  }
}
