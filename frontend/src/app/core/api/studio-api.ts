import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, filter, map, throwError } from 'rxjs';
import { ApiResponse } from './api.models';
import { ApiClient } from './api-client';
import { toApiError } from './api-error';
import {
  MyAvailability,
  MyBusyDay,
  MyPackage,
  MyService,
  PackageRequest,
  Review,
  ReviewPage,
  ReviewRequest,
  ServiceRequest,
  UploadEvent,
  VendorMedia,
  VendorProfileForm,
  VendorProfileRequest,
  VendorStats,
} from './studio.models';

/** The signed-in vendor's own business: profile, photos, calendar and numbers (Phase 5). */
@Injectable({ providedIn: 'root' })
export class StudioApi {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  profile(): Observable<VendorProfileForm> {
    return this.api.get<VendorProfileForm>('/vendors/me/profile');
  }

  saveProfile(profile: VendorProfileRequest): Observable<VendorProfileForm> {
    return this.api.put<VendorProfileForm>('/vendors/me/profile', profile);
  }

  media(): Observable<VendorMedia[]> {
    return this.api.get<VendorMedia[]>('/vendors/me/media');
  }

  /** Uploads one photo, reporting progress until the server answers with the saved photo. */
  upload(file: File, caption: string | null): Observable<UploadEvent> {
    const body = new FormData();
    body.append('file', file, file.name);
    if (caption) {
      body.append('caption', caption);
    }
    return this.http
      .post<ApiResponse<VendorMedia>>(`${this.api.baseUrl}/vendors/me/media`, body, {
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        filter((e) => e.type === HttpEventType.UploadProgress || e.type === HttpEventType.Response),
        map((e): UploadEvent => {
          if (e.type === HttpEventType.Response) {
            return { kind: 'done', media: e.body!.data };
          }
          const total = 'total' in e && e.total ? e.total : file.size || 1;
          const loaded = 'loaded' in e ? e.loaded : 0;
          return { kind: 'progress', percent: Math.min(100, Math.round((loaded / total) * 100)) };
        }),
        catchError((err: unknown) => throwError(() => toApiError(err))),
      );
  }

  setCaption(id: number, caption: string | null): Observable<VendorMedia> {
    return this.api.patch<VendorMedia>(`/vendors/me/media/${id}`, { caption });
  }

  /** Makes a photo the cover; returns the gallery in its new order. */
  setCover(id: number): Observable<VendorMedia[]> {
    return this.api.post<VendorMedia[]>(`/vendors/me/media/${id}/cover`, null);
  }

  deleteMedia(id: number): Observable<unknown> {
    return this.api.delete<unknown>(`/vendors/me/media/${id}`);
  }

  /** Busy days between two `YYYY-MM-DD` dates (at most 93 days), with the vendor's notes. */
  availability(from: string, to: string): Observable<MyAvailability> {
    return this.api.get<MyAvailability>('/vendors/me/availability', { from, to });
  }

  blockDay(date: string, note: string | null): Observable<MyBusyDay> {
    return this.api.put<MyBusyDay>(`/vendors/me/availability/${date}`, { note });
  }

  unblockDay(date: string): Observable<unknown> {
    return this.api.delete<unknown>(`/vendors/me/availability/${date}`);
  }

  stats(year: number): Observable<VendorStats> {
    return this.api.get<VendorStats>('/vendors/me/stats', { year });
  }

  reviews(page = 0, size = 10): Observable<ReviewPage> {
    return this.api.get<ReviewPage>('/vendors/me/reviews', { page, size });
  }

  /** Adds or replaces the vendor's public reply. */
  reply(reviewId: number, body: string): Observable<Review> {
    return this.api.put<Review>(`/reviews/${reviewId}/reply`, { body });
  }
}

/** The signed-in vendor's services and packages (Phase 5). */
@Injectable({ providedIn: 'root' })
export class OfferingApi {
  private readonly api = inject(ApiClient);

  list(): Observable<MyService[]> {
    return this.api.get<MyService[]>('/vendors/me/services');
  }

  createService(service: ServiceRequest): Observable<MyService> {
    return this.api.post<MyService>('/services', service);
  }

  updateService(id: number, service: ServiceRequest): Observable<MyService> {
    return this.api.put<MyService>(`/services/${id}`, service);
  }

  deleteService(id: number): Observable<unknown> {
    return this.api.delete<unknown>(`/services/${id}`);
  }

  createPackage(pkg: PackageRequest): Observable<MyPackage> {
    return this.api.post<MyPackage>('/packages', pkg);
  }

  updatePackage(id: number, pkg: PackageRequest): Observable<MyPackage> {
    return this.api.put<MyPackage>(`/packages/${id}`, pkg);
  }

  deletePackage(id: number): Observable<unknown> {
    return this.api.delete<unknown>(`/packages/${id}`);
  }
}

/** Verified reviews: public list and the customer's review of a completed booking (Phase 5). */
@Injectable({ providedIn: 'root' })
export class ReviewApi {
  private readonly api = inject(ApiClient);

  forVendor(slug: string, page = 0, size = 5): Observable<ReviewPage> {
    return this.api.get<ReviewPage>(`/vendors/${encodeURIComponent(slug)}/reviews`, { page, size });
  }

  create(review: ReviewRequest): Observable<Review> {
    return this.api.post<Review>('/reviews', review);
  }
}
