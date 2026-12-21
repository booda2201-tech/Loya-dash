import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map } from 'rxjs/operators';
import { of } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { asApiError } from './api';
import { Permission } from './permissions';
import { SubLookupsService } from './lookups.service';
import { SubScopeService } from './scope.service';
import { SubSessionService } from './session.service';

/** Loads the session profile and reference data once before any page renders. */
export const subAccessGuard: CanActivateFn = () => {
  const session = inject(SubSessionService);
  const scope = inject(SubScopeService);
  const lookups = inject(SubLookupsService);
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!session.allowed) {
    return router.parseUrl('/login');
  }
  const userId = auth.user?.id ?? '';
  if (!session.profile || session.profile.id !== userId) {
    lookups.reset();
  }
  return session.ensure().pipe(
    map(() => {
      if (session.profile) {
        scope.init(session.profile);
      }
      return true;
    }),
    // Stay inside the shell. Redirecting to another route during the first navigation cancels it and leaves `/` blank.
    catchError((error: unknown) => {
      lookups.reset();
      session.profile = null;
      session.bootError = asApiError(error);
      return of(true);
    }),
  );
};

/** Route-level permission check (UI only; the Backend enforces the real one). */
export const subPermissionGuard: CanActivateFn = (route) => {
  const session = inject(SubSessionService);
  const router = inject(Router);
  const needed = (route.data['perm'] as Permission | Permission[] | undefined) ?? [];
  const list = Array.isArray(needed) ? needed : [needed];
  if (session.can(...list)) {
    return true;
  }
  // The customer app has its own home; any dashboard link takes the customer there instead of a dead end.
  if (session.isCustomer && route.routeConfig?.path === '') {
    return router.parseUrl('/subscriptions/my-cards');
  }
  return router.parseUrl('/subscriptions/forbidden');
};
