import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { VendorDetail, VendorPackage } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { VendorApi } from '../../core/api/eventora-api';
import { AuthService } from '../../core/auth/auth.service';
import { CompareItem } from '../../core/compare/compare.store';
import { guestsKey } from '../../core/format/guests';
import { TranslatedTitleStrategy } from '../../core/i18n/translated-title.strategy';
import { SkipLinkDirective } from '../../shared/directives/skip-link.directive';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { AvailabilityCalendar } from '../../shared/ui/availability-calendar';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { CompareToggle } from '../../shared/ui/compare-toggle';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { FavouriteButton } from '../../shared/ui/favourite-button';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { VendorReviews } from '../reviews/vendor-reviews';
import { displayHost, instagramLink, websiteUrl } from './vendor-links';
import { VendorWhere } from './vendor-where';

/**
 * Public vendor profile: who they are, where they work, their services and packages, their
 * policies and busy days. Contact details are never shown; enquiries arrive with booking requests,
 * which guests and customers can start from here (guests sign in first).
 */
@Component({
  selector: 'ev-vendor-detail-page',
  imports: [
    RouterLink,
    TranslatePipe,
    LucideDynamicIcon,
    PricePipe,
    SkipLinkDirective,
    AvailabilityCalendar,
    CategoryVisual,
    CompareToggle,
    DemoBadge,
    FavouriteButton,
    EmptyState,
    ErrorState,
    FormAlert,
    VendorReviews,
    VendorWhere,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vendor-detail.page.html',
})
export class VendorDetailPage {
  private readonly api = inject(VendorApi);
  private readonly titles = inject(TranslatedTitleStrategy);
  private readonly auth = inject(AuthService);

  /** From the `:slug` path parameter. */
  readonly slug = input.required<string>();

  protected readonly vendor = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.api.detail(params),
  });

  protected readonly data = computed<VendorDetail | null>(() =>
    this.vendor.hasValue() ? this.vendor.value() : null,
  );
  protected readonly error = computed<ApiError | null>(() => {
    const err = this.vendor.error();
    return err ? toApiError(err) : null;
  });
  /** An unknown or malformed slug: show "not found" rather than a retry. */
  protected readonly notFound = computed(() => {
    const code = this.error()?.code;
    return code === 'NOT_FOUND' || code === 'VALIDATION_FAILED';
  });

  protected readonly website = computed(() => websiteUrl(this.data()?.website));
  protected readonly websiteHost = computed(() => {
    const href = this.website();
    return href ? displayHost(href) : '';
  });
  protected readonly instagram = computed(() => instagramLink(this.data()?.instagram));
  protected readonly packageCount = computed(
    () => this.data()?.services.reduce((n, s) => n + s.packages.length, 0) ?? 0,
  );

  protected readonly signedIn = this.auth.isAuthenticated;
  /** Guests (who sign in on the way) and customers can request a booking; vendors and admins can't. */
  protected readonly canBook = computed(() => !this.signedIn() || this.auth.role() === 'CUSTOMER');

  protected readonly guestsKey = guestsKey;

  constructor() {
    // Show the vendor's name in the browser tab once it has loaded.
    effect(() => this.titles.setPageTitle(this.data()?.businessName ?? null));
  }

  protected compareItem(vendor: VendorDetail, pkg: VendorPackage): CompareItem {
    return {
      id: pkg.id,
      name: pkg.name,
      vendorName: vendor.businessName,
      vendorSlug: vendor.slug,
      demo: pkg.demo,
    };
  }
}
