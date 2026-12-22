import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/auth/auth.guards';
import { REQUIRES_AUTH } from './core/auth/auth.service';
import { ADMIN_ROUTES } from './features/admin/admin.routes';
import { COMPLAINT_ROUTES } from './features/complaints/complaints.routes';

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
        path: 'vendors/:slug/book',
        title: 'titles.bookVendor',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/bookings/booking-request.page').then((m) => m.BookingRequestPage),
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
        // A guest's private reply page: no sign-in, the token in the link is the key.
        path: 'rsvp/:token',
        title: 'titles.rsvp',
        loadComponent: () => import('./features/rsvp/rsvp.page').then((m) => m.RsvpPage),
      },
      {
        // An invitation to plan an event together: anyone with the link can see it or say no;
        // joining asks for sign-in on the page itself, so it works before having an account.
        path: 'join/:token',
        title: 'titles.join',
        loadComponent: () => import('./features/join/join.page').then((m) => m.JoinPage),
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
        path: 'app/events',
        title: 'titles.events',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/events/events.page').then((m) => m.EventsPage),
      },
      {
        path: 'app/events/new',
        title: 'titles.newEvent',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/events/event-form.page').then((m) => m.EventFormPage),
      },
      {
        path: 'app/events/:id',
        title: 'titles.event',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/events/event-overview.page').then((m) => m.EventOverviewPage),
      },
      {
        path: 'app/events/:id/edit',
        title: 'titles.editEvent',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/events/event-form.page').then((m) => m.EventFormPage),
      },
      {
        path: 'app/events/:id/budget',
        title: 'titles.budget',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/planning/budget.page').then((m) => m.BudgetPage),
      },
      {
        path: 'app/events/:id/checklist',
        title: 'titles.checklist',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/planning/checklist.page').then((m) => m.ChecklistPage),
      },
      {
        path: 'app/events/:id/guests',
        title: 'titles.guests',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/planning/guests.page').then((m) => m.GuestsPage),
      },
      {
        path: 'app/events/:id/invitation',
        title: 'titles.invitation',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/planning/invitation.page').then((m) => m.InvitationPage),
      },
      {
        path: 'app/events/:id/team',
        title: 'titles.team',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/team/team.page').then((m) => m.TeamPage),
      },
      {
        path: 'app/bookings',
        title: 'titles.bookings',
        canActivate: [roleGuard('CUSTOMER')],
        data: { ...protectedArea, viewer: 'CUSTOMER' },
        loadComponent: () => import('./features/bookings/bookings.page').then((m) => m.BookingsPage),
      },
      {
        path: 'app/bookings/:id',
        title: 'titles.booking',
        canActivate: [roleGuard('CUSTOMER')],
        data: { ...protectedArea, viewer: 'CUSTOMER' },
        loadComponent: () =>
          import('./features/bookings/booking-detail.page').then((m) => m.BookingDetailPage),
      },
      {
        path: 'app/messages',
        title: 'titles.messages',
        canActivate: [roleGuard('CUSTOMER')],
        data: { ...protectedArea, viewer: 'CUSTOMER' },
        loadComponent: () => import('./features/messages/messages.page').then((m) => m.MessagesPage),
      },
      {
        path: 'app/assistant',
        title: 'titles.assistant',
        canActivate: [roleGuard('CUSTOMER')],
        data: protectedArea,
        loadComponent: () => import('./features/assistant/assistant.page').then((m) => m.AssistantPage),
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
        path: 'vendor/bookings',
        title: 'titles.requests',
        canActivate: [roleGuard('VENDOR')],
        data: { ...protectedArea, viewer: 'VENDOR' },
        loadComponent: () => import('./features/bookings/bookings.page').then((m) => m.BookingsPage),
      },
      {
        path: 'vendor/bookings/:id',
        title: 'titles.booking',
        canActivate: [roleGuard('VENDOR')],
        data: { ...protectedArea, viewer: 'VENDOR' },
        loadComponent: () =>
          import('./features/bookings/booking-detail.page').then((m) => m.BookingDetailPage),
      },
      {
        path: 'vendor/messages',
        title: 'titles.messages',
        canActivate: [roleGuard('VENDOR')],
        data: { ...protectedArea, viewer: 'VENDOR' },
        loadComponent: () => import('./features/messages/messages.page').then((m) => m.MessagesPage),
      },
      {
        path: 'vendor/profile',
        title: 'titles.studioProfile',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/studio/profile/studio-profile.page').then((m) => m.StudioProfilePage),
      },
      {
        path: 'vendor/photos',
        title: 'titles.studioPhotos',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/studio/photos/studio-photos.page').then((m) => m.StudioPhotosPage),
      },
      {
        path: 'vendor/services',
        title: 'titles.studioServices',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/studio/services/studio-services.page').then((m) => m.StudioServicesPage),
      },
      {
        path: 'vendor/calendar',
        title: 'titles.studioCalendar',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/studio/calendar/studio-calendar.page').then((m) => m.StudioCalendarPage),
      },
      {
        path: 'vendor/earnings',
        title: 'titles.studioEarnings',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/studio/earnings/studio-earnings.page').then((m) => m.StudioEarningsPage),
      },
      {
        path: 'vendor/reviews',
        title: 'titles.studioReviews',
        canActivate: [roleGuard('VENDOR')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/studio/reviews/studio-reviews.page').then((m) => m.StudioReviewsPage),
      },
      {
        path: 'admin',
        title: 'titles.admin',
        canActivate: [roleGuard('ADMIN')],
        data: protectedArea,
        loadComponent: () =>
          import('./features/dashboard/admin-dashboard.page').then((m) => m.AdminDashboardPage),
      },
      ...ADMIN_ROUTES,
      ...COMPLAINT_ROUTES,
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
