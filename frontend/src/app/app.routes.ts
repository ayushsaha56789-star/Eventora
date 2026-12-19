import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/auth/auth.guards';
import { REQUIRES_AUTH } from './core/auth/auth.service';

/** Marks routes that need a signed-in user (see AuthService.endSession). */
const protectedArea = { [REQUIRES_AUTH]: true };

/** Route `title` values are i18n keys; see TranslatedTitleStrategy. */
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./layout/public-layout').then((m) => m.PublicLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'titles.home',
        loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'vendors',
        title: 'titles.vendors',
        loadComponent: () => import('./features/vendors/vendors.page').then((m) => m.VendorsPage),
      },
      {
        path: 'vendors/:slug',
        title: 'titles.vendorProfile',
        loadComponent: () =>
          import('./features/vendor-detail/vendor-detail.page').then((m) => m.VendorDetailPage),
      },
      {
        path: 'compare',
        title: 'titles.compare',
        loadComponent: () => import('./features/compare/compare.page').then((m) => m.ComparePage),
      },
      {
        path: 'events/:code',
        title: 'titles.eventGuide',
        loadComponent: () => import('./features/event-guide/event-guide.page').then((m) => m.EventGuidePage),
      },
      {
        path: 'login',
        title: 'titles.login',
        canActivate: [guestGuard],
        loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
      },
      {
        path: 'register',
        title: 'titles.register',
        canActivate: [guestGuard],
        loadComponent: () => import('./features/auth/register.page').then((m) => m.RegisterPage),
      },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./layout/dashboard-layout').then((m) => m.DashboardLayout),
    data: protectedArea,
    children: [
      {
        path: 'app',
        title: 'titles.customer',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/dashboard/customer-dashboard.page').then((m) => m.CustomerDashboardPage),
      },
      {
        path: 'app/favourites',
        title: 'titles.favourites',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/favourites/favourites.page').then((m) => m.FavouritesPage),
      },
      {
        path: 'vendor',
        title: 'titles.vendor',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/dashboard/vendor-dashboard.page').then((m) => m.VendorDashboardPage),
      },
      {
        path: 'admin',
        title: 'titles.admin',
        canActivate: [roleGuard('ADMIN')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/dashboard/admin-dashboard.page').then((m) => m.AdminDashboardPage),
      },
      {
        path: 'account',
        title: 'titles.account',
        canActivate: [authGuard],
        data: protectedArea,
        loadComponent: () => import('./features/account/account.page').then((m) => m.AccountPage),
      },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./layout/public-layout').then((m) => m.PublicLayout),
    children: [
      {
        path: '**',
        title: 'titles.notFound',
        loadComponent: () =>
          import('./features/not-found/not-found.page').then((m) => m.NotFoundPage),
      },
    ],
  },
];
