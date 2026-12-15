import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { SubscriptionsApi } from './api';
import { SubRole, SessionProfile } from './models';
import { Permission, ROLE_PERMISSIONS } from './permissions';

const ROLE_KEY = 'loya-sub-role';
export const PREVIEW_ROLES: SubRole[] = ['superAdmin', 'merchant', 'cashier', 'customer'];

/**
 * Who is using the module and what the UI may show.
 *
 * With the mock on, the role is a preview switch (top bar) so both dashboards can be reviewed without
 * Backend accounts. With the mock off, the dashboard login decides: `admin` is the Super Admin; the cashier
 * session will come from the Backend once its contract is final.
 */
@Injectable()
export class SubSessionService {
  profile: SessionProfile | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly auth: AuthService,
  ) {}

  get isPreview(): boolean {
    return environment.subscriptionMock;
  }

  get role(): SubRole {
    if (this.isPreview) {
      const saved = localStorage.getItem(ROLE_KEY) as SubRole | null;
      return saved && PREVIEW_ROLES.includes(saved) ? saved : 'superAdmin';
    }
    if (this.auth.isAdmin) {
      return 'superAdmin';
    }
    if (this.auth.isMerchant) {
      return 'merchant';
    }
    if (this.auth.isCustomer) {
      return 'customer';
    }
    return 'cashier';
  }

  /** Platform Super Admin (sees every merchant). */
  get isAdmin(): boolean {
    return this.role === 'superAdmin';
  }

  get isMerchant(): boolean {
    return this.role === 'merchant';
  }

  /** Super Admin or merchant: the management dashboard. */
  get isManager(): boolean {
    return this.role === 'superAdmin' || this.role === 'merchant';
  }

  get isCashier(): boolean {
    return this.role === 'cashier';
  }

  get isCustomer(): boolean {
    return this.role === 'customer';
  }

  get allowed(): boolean {
    return this.isPreview || this.auth.isLoggedIn;
  }

  can(...permissions: Permission[]): boolean {
    const granted = ROLE_PERMISSIONS[this.role];
    return permissions.length === 0 || permissions.some((permission) => granted.includes(permission));
  }

  load(): Observable<SessionProfile> {
    return this.api.profile(this.role).pipe(tap((profile) => (this.profile = profile)));
  }

  ensure(): Observable<boolean> {
    if (this.profile && this.profile.role === this.role) {
      return new Observable((observer) => {
        observer.next(true);
        observer.complete();
      });
    }
    return this.load().pipe(map(() => true));
  }

  preview(role: SubRole): void {
    localStorage.setItem(ROLE_KEY, role);
    this.profile = null;
  }
}
