import { Routes } from '@angular/router';
import { roleGuard } from '../../core/auth/auth.guards';
import { REQUIRES_AUTH } from '../../core/auth/auth.service';

const page = () => import('./complaints.page').then((m) => m.ComplaintsPage);

/** "Help & complaints" for customers and vendors (Phase 7). `?booking=` opens the form for that booking. */
export const COMPLAINT_ROUTES: Routes = [
  {
    path: 'app/complaints',
    title: 'titles.complaints',
    canActivate: [roleGuard('CUSTOMER')],
    data: { [REQUIRES_AUTH]: true, viewer: 'CUSTOMER' },
    loadComponent: page,
  },
  {
    path: 'vendor/complaints',
    title: 'titles.complaints',
    canActivate: [roleGuard('VENDOR')],
    data: { [REQUIRES_AUTH]: true, viewer: 'VENDOR' },
    loadComponent: page,
  },
];
