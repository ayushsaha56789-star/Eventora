import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { ApiClient } from './api-client';
import {
  AdminStats,
  EventCategory,
  EventCategoryDetail,
  EventGroup,
  HomeFeed,
  Page,
  UpdateProfileRequest,
  UserProfile,
  VendorCard,
  VendorCategory,
  VendorDashboard,
  VendorSearchParams,
} from './api.models';

/** Public catalogue: home feed and categories. */
@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly api = inject(ApiClient);
  private vendorCategories$?: Observable<VendorCategory[]>;
  private eventCategories$?: Observable<EventCategory[]>;

  home(): Observable<HomeFeed> {
    return this.api.get<HomeFeed>('/home');
  }

  /** All event categories (cached: they change only with a deployment). */
  eventCategories(): Observable<EventCategory[]> {
    this.eventCategories$ ??= this.api
      .get<EventCategory[]>('/categories/events')
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.eventCategories$;
  }

  eventCategoriesByGroup(group: EventGroup): Observable<EventCategory[]> {
    return this.api.get<EventCategory[]>('/categories/events', { group });
  }

  eventCategory(code: string): Observable<EventCategoryDetail> {
    return this.api.get<EventCategoryDetail>(`/categories/events/${encodeURIComponent(code)}`);
  }

  /** All vendor service categories (cached). */
  vendorCategories(): Observable<VendorCategory[]> {
    this.vendorCategories$ ??= this.api
      .get<VendorCategory[]>('/categories/vendors')
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.vendorCategories$;
  }
}

/** Vendor directory and the signed-in vendor's own summary. */
@Injectable({ providedIn: 'root' })
export class VendorApi {
  private readonly api = inject(ApiClient);

  search(params: VendorSearchParams): Observable<Page<VendorCard>> {
    return this.api.get<Page<VendorCard>>('/vendors', { ...params });
  }

  myDashboard(): Observable<VendorDashboard> {
    return this.api.get<VendorDashboard>('/vendors/me');
  }
}

/** The signed-in user's profile. */
@Injectable({ providedIn: 'root' })
export class UserApi {
  private readonly api = inject(ApiClient);

  profile(): Observable<UserProfile> {
    return this.api.get<UserProfile>('/users/me');
  }

  update(changes: UpdateProfileRequest): Observable<UserProfile> {
    return this.api.patch<UserProfile>('/users/me', changes);
  }
}

/** Admin-only reports. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly api = inject(ApiClient);

  stats(): Observable<AdminStats> {
    return this.api.get<AdminStats>('/admin/stats');
  }
}
