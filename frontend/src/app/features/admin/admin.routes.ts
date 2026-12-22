import { Routes } from '@angular/router';
import { roleGuard } from '../../core/auth/auth.guards';
import { REQUIRES_AUTH } from '../../core/auth/auth.service';

const adminArea = { [REQUIRES_AUTH]: true };
const admin = [roleGuard('ADMIN')];

/** Admin tools (Phase 7), inside the dashboard layout next to the `/admin` overview. */
export const ADMIN_ROUTES: Routes = [
  {
    path: 'admin/vendors',
    title: 'titles.adminVendors',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-vendors.page').then((m) => m.AdminVendorsPage),
  },
  {
    path: 'admin/vendors/:id',
    title: 'titles.adminVendor',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-vendor-detail.page').then((m) => m.AdminVendorDetailPage),
  },
  {
    path: 'admin/users',
    title: 'titles.adminUsers',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-users.page').then((m) => m.AdminUsersPage),
  },
  {
    path: 'admin/categories',
    title: 'titles.adminCategories',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-categories.page').then((m) => m.AdminCategoriesPage),
  },
  {
    path: 'admin/bookings',
    title: 'titles.adminBookings',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-bookings.page').then((m) => m.AdminBookingsPage),
  },
  {
    path: 'admin/payments',
    title: 'titles.adminPayments',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-payments.page').then((m) => m.AdminPaymentsPage),
  },
  {
    path: 'admin/reviews',
    title: 'titles.adminReviews',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-reviews.page').then((m) => m.AdminReviewsPage),
  },
  {
    path: 'admin/complaints',
    title: 'titles.adminComplaints',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-complaints.page').then((m) => m.AdminComplaintsPage),
  },
  {
    path: 'admin/reports',
    title: 'titles.adminReports',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-reports.page').then((m) => m.AdminReportsPage),
  },
  {
    path: 'admin/settings',
    title: 'titles.adminSettings',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-settings.page').then((m) => m.AdminSettingsPage),
  },
  {
    path: 'admin/activity',
    title: 'titles.adminActivity',
    canActivate: admin,
    data: adminArea,
    loadComponent: () => import('./admin-activity.page').then((m) => m.AdminActivityPage),
  },
];
