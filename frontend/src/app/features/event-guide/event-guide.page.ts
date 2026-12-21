import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { of, switchMap } from 'rxjs';
import { EventCategoryDetail } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CatalogApi, VendorApi } from '../../core/api/eventora-api';
import { AuthService } from '../../core/auth/auth.service';
import { BUDGET_MAX, parseBudget, splitBudget } from '../../core/format/budget';
import { formatInr } from '../../core/format/price';
import { TranslatedTitleStrategy } from '../../core/i18n/translated-title.strategy';
import { SkipLinkDirective } from '../../shared/directives/skip-link.directive';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { VendorCard } from '../../shared/ui/vendor-card';

const BUDGET_PRESETS = [50_000, 150_000, 300_000, 800_000];
const DEFAULT_BUDGET = 150_000;
const FEATURED_VENDORS = 3;

/**
 * Planning guide for one event type: the services it usually needs, a sample budget split, a few
 * vendors who cover it and a preview of the planning checklist.
 */
@Component({
  selector: 'ev-event-guide-page',
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    LucideDynamicIcon,
    SkipLinkDirective,
    CategoryVisual,
    EmptyState,
    ErrorState,
    VendorCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-guide.page.html',
})
export class EventGuidePage {
  private readonly catalog = inject(CatalogApi);
  private readonly vendorsApi = inject(VendorApi);
  private readonly translate = inject(TranslateService);
  private readonly titles = inject(TranslatedTitleStrategy);
  private readonly auth = inject(AuthService);

  /** From the `:code` path parameter. */
  readonly code = input.required<string>();

  protected readonly signedIn = this.auth.isAuthenticated;
  /** Guests (who sign in on the way) and customers can start planning; vendors and admins can't. */
  protected readonly canPlan = computed(() => !this.signedIn() || this.auth.role() === 'CUSTOMER');

  protected readonly budgetPresets = BUDGET_PRESETS;
  protected readonly budgetMax = BUDGET_MAX;

  protected readonly guide = rxResource({
    params: () => this.code(),
    stream: ({ params }) => this.catalog.eventCategory(params),
  });

  protected readonly data = computed<EventCategoryDetail | null>(() =>
    this.guide.hasValue() ? this.guide.value() : null,
  );
  protected readonly error = computed<ApiError | null>(() => {
    const err = this.guide.error();
    return err ? toApiError(err) : null;
  });
  protected readonly notFound = computed(() => {
    const code = this.error()?.code;
    return code === 'NOT_FOUND' || code === 'VALIDATION_FAILED';
  });

  /** Essential services first, keeping the API's order within each group. */
  protected readonly services = computed(() => {
    const list = this.data()?.suggestedServices ?? [];
    return [...list.filter((s) => s.essential), ...list.filter((s) => !s.essential)];
  });
  protected readonly essentialServices = computed(() => this.services().filter((s) => s.essential));

  // ---- Budget split ----
  protected readonly budgetTotal = signal(DEFAULT_BUDGET);
  protected readonly budgetRows = computed(() => splitBudget(this.services(), this.budgetTotal()));

  protected setBudget(value: number | string | null): void {
    this.budgetTotal.set(parseBudget(value));
  }

  protected inr(amount: number): string {
    return formatInr(amount);
  }

  // ---- A few vendors for this event (real listings; empty until vendors sign up) ----
  protected readonly vendors = rxResource({
    params: () => (this.data() ? this.code() : undefined),
    stream: ({ params }) => this.vendorsApi.search({ eventType: params, size: FEATURED_VENDORS }),
  });

  /** The event name in the current language, for the browser tab. */
  private readonly eventName = toSignal(
    toObservable(this.data).pipe(
      switchMap((d) =>
        d
          ? this.translate.stream('cat.event.' + d.category.code, { fallback: d.category.name })
          : of(null),
      ),
    ),
    { initialValue: null },
  );

  constructor() {
    effect(() => {
      const name = this.eventName();
      this.titles.setPageTitle(typeof name === 'string' ? name : null);
    });
  }
}
