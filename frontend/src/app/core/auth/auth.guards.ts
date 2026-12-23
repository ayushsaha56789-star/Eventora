import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Role } from '../api/api.models';
import { AuthService } from './auth.service';

/**
 * Guards answer at once when the access token is valid (or nobody is signed in). When it has
 * expired they wait for AuthService to renew it, so a returning user goes straight to the page.
 */

/** Requires a signed-in user; otherwise sends them to /login and back afterwards. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const hadSession = auth.isAuthenticated();
  return whenKnown(auth.ensureSignedIn(), (signedIn) =>
    signedIn ? true : toLogin(router, state.url, hadSession),
  );
};

/** Requires one of the given roles. Signed-in users with another role go to their own home. */
export function roleGuard(...roles: Role[]): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const hadSession = auth.isAuthenticated();
    return whenKnown(auth.ensureSignedIn(), (signedIn) => {
      if (!signedIn) {
        return toLogin(router, state.url, hadSession);
      }
      const role = auth.role();
      return role && roles.includes(role) ? true : router.parseUrl(auth.homeRoute());
    });
  };
}

/** For /login and /register: signed-in users go straight to their dashboard. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return whenKnown(auth.ensureSignedIn(), (signedIn) => (signedIn ? router.parseUrl(auth.homeRoute()) : true));
};

/** `expired=1` tells the sign-in page to explain that the earlier sign-in has ended. */
function toLogin(router: Router, returnUrl: string, sessionEnded: boolean): UrlTree {
  return router.createUrlTree(['/login'], {
    queryParams: sessionEnded ? { returnUrl, expired: 1 } : { returnUrl },
  });
}

function whenKnown<T>(value: boolean | Promise<boolean>, next: (signedIn: boolean) => T): T | Promise<T> {
  return typeof value === 'boolean' ? next(value) : value.then(next);
}
