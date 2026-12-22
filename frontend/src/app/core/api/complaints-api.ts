import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from './api-client';
import { Page } from './api.models';
import { COMPLAINTS_PAGE_SIZE, MyComplaint, RaiseComplaintRequest } from './complaints.models';

/** `/api/complaints`: a customer's or vendor's own complaints. */
@Injectable({ providedIn: 'root' })
export class ComplaintsApi {
  private readonly api = inject(ApiClient);

  mine(page = 0, size = COMPLAINTS_PAGE_SIZE): Observable<Page<MyComplaint>> {
    return this.api.get<Page<MyComplaint>>('/complaints/mine', { page, size });
  }

  raise(request: RaiseComplaintRequest): Observable<MyComplaint> {
    return this.api.post<MyComplaint>('/complaints', request);
  }
}
